import {
  DeleteObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { createPresignedPost } from '@aws-sdk/s3-presigned-post';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { Inject, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Readable } from 'node:stream';
import { S3 } from './storage.constants';
@Injectable()
export class StorageService {
  private readonly bucket: string;

  constructor(
    @Inject(S3)
    private readonly client: S3Client,
    private readonly config: ConfigService,
  ) {
    this.bucket = this.config.getOrThrow<string>('storage.bucket');
  }

  async upload(params: {
    key: string;
    body: Buffer | Uint8Array | Readable | string;
    contentType?: string;
  }) {
    await this.client.send(
      new PutObjectCommand({
        Bucket: this.bucket,
        Key: params.key,
        Body: params.body,
        ContentType: params.contentType,
      }),
    );

    return {
      key: params.key,
    };
  }

  /**
   * Browser-facing POST policy. The key, the Content-Type and the size range
   * are pinned by the signature, so a client cannot store anything the presign
   * endpoint did not describe — `file.type` from the browser is irrelevant.
   */
  async createUploadPost(params: {
    key: string;
    contentType: string;
    maxBytes: number;
    expiresIn: number;
  }) {
    const { url, fields } = await createPresignedPost(this.client, {
      Bucket: this.bucket,
      Key: params.key,
      Expires: params.expiresIn,
      Fields: {
        'Content-Type': params.contentType,
        success_action_status: '204',
      },
      Conditions: [
        ['eq', '$key', params.key],
        ['eq', '$Content-Type', params.contentType],
        ['content-length-range', 1, params.maxBytes],
      ],
    });

    return { url, fields };
  }

  async download(key: string) {
    return this.client.send(
      new GetObjectCommand({
        Bucket: this.bucket,
        Key: key,
      }),
    );
  }

  async downloadBytes(key: string): Promise<Uint8Array> {
    const object = await this.download(key);
    if (!object.Body) return new Uint8Array();
    return object.Body.transformToByteArray();
  }

  async exists(key: string): Promise<boolean> {
    try {
      await this.client.send(
        new HeadObjectCommand({
          Bucket: this.bucket,
          Key: key,
        }),
      );

      return true;
    } catch {
      return false;
    }
  }

  /** HeadObject metadata, or `null` when the object does not exist. */
  async stat(
    key: string,
  ): Promise<{ size: number; contentType: string } | null> {
    try {
      const head = await this.client.send(
        new HeadObjectCommand({
          Bucket: this.bucket,
          Key: key,
        }),
      );

      return {
        size: head.ContentLength ?? 0,
        contentType: head.ContentType ?? '',
      };
    } catch {
      return null;
    }
  }

  /** First bytes of an object, used for signature checks. */
  async readHead(key: string, bytes: number): Promise<Uint8Array> {
    const object = await this.client.send(
      new GetObjectCommand({
        Bucket: this.bucket,
        Key: key,
        Range: `bytes=0-${Math.max(0, bytes - 1)}`,
      }),
    );

    if (!object.Body) return new Uint8Array();

    return object.Body.transformToByteArray();
  }

  /**
   * Full object, but only when it fits in `maxBytes`. The size is read from
   * the response header first, so an oversized object is never buffered.
   */
  async downloadCapped(
    key: string,
    maxBytes: number,
  ): Promise<Uint8Array | null> {
    const object = await this.client.send(
      new GetObjectCommand({
        Bucket: this.bucket,
        Key: key,
      }),
    );

    if (!object.Body) return new Uint8Array();
    if ((object.ContentLength ?? 0) > maxBytes) {
      // Node's body is a Readable; abort it instead of buffering a huge file.
      (object.Body as { destroy?: () => void }).destroy?.();
      return null;
    }

    return object.Body.transformToByteArray();
  }

  async getSignedUrl(key: string, expiresIn = 60 * 60) {
    return getSignedUrl(
      this.client,
      new GetObjectCommand({
        Bucket: this.bucket,
        Key: key,
      }),
      {
        expiresIn,
      },
    );
  }

  async delete(key: string) {
    await this.client.send(
      new DeleteObjectCommand({
        Bucket: this.bucket,
        Key: key,
      }),
    );
  }
  async updateFileContent(key: string, content: string) {
    await this.client.send(
      new PutObjectCommand({
        Bucket: this.bucket,
        Key: key,
        Body: content,
        ContentType: 'text/plain; charset=utf-8',
      }),
    );
  }
  async getFileContent(
    key: string,
  ): Promise<{ content: string; contentType: string }> {
    try {
      const object = await this.client.send(
        new GetObjectCommand({
          Bucket: this.bucket,
          Key: key,
        }),
      );

      if (!object.Body) {
        return { content: '', contentType: 'text/plain; charset=utf-8' };
      }

      const content = await object.Body.transformToString('utf-8');
      return {
        content,
        contentType: object.ContentType || 'text/plain; charset=utf-8',
      };
    } catch (error: any) {
      if (error.name === 'NoSuchKey' || error.Code === 'NoSuchKey') {
        return { content: '', contentType: 'text/plain; charset=utf-8' };
      }
      throw error;
    }
  }
}
