import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Post,
} from '@nestjs/common';
import { RESPONSE_MESSAGES } from '@loveble/utils';
import { Auth, AuthUser } from 'src/common/decorator/auth-user.decorator';
import type { User } from 'src/common/database/schema';
import { fail, success } from 'src/common/utils/response.util';
import { StorageService } from './storage.service';
import {
  CHAT_UPLOAD_TTL_SECONDS,
  createChatUploadKey,
  matchesFileSignature,
  parseChatUploadKey,
  resolveChatUploadType,
} from './chat-upload.policy';
import type {
  ChatAttachmentUrlsDto,
  ChatUploadKeyDto,
  ConfirmChatUploadDto,
  PresignChatUploadDto,
} from './dto/chat-upload.dto';
import {
  ChatAttachmentUrlsSchema,
  ChatUploadKeySchema,
  ConfirmChatUploadSchema,
  PresignChatUploadSchema,
} from './dto/chat-upload.dto';

/** Bytes read for the magic-number check; ZIP/DOCX needs more than 4. */
const SIGNATURE_HEAD_BYTES = 512;

@Controller('storage')
@Auth()
export class StorageController {
  constructor(private readonly storage: StorageService) {}

  /**
   * Step 1 of the upload: describe the file, get a signed POST policy back.
   * The key and the Content-Type are generated here, never taken from the
   * client, so the signature pins exactly one object.
   */
  @Post('chat/presign')
  async presignChatUpload(
    @Body({ schema: PresignChatUploadSchema }) body: PresignChatUploadDto,
    @AuthUser() user: User,
  ) {
    const type = resolveChatUploadType(body.name);
    if (!type) {
      throw new BadRequestException(
        fail(RESPONSE_MESSAGES.STORAGE.UPLOAD_UNSUPPORTED_TYPE),
      );
    }
    if (body.size > type.maxBytes) {
      throw new BadRequestException(
        fail(RESPONSE_MESSAGES.STORAGE.UPLOAD_TOO_LARGE),
      );
    }

    const key = createChatUploadKey(String(user.id), type.extension);
    const { url, fields } = await this.storage.createUploadPost({
      key,
      contentType: type.contentType,
      maxBytes: type.maxBytes,
      expiresIn: CHAT_UPLOAD_TTL_SECONDS,
    });

    return success(RESPONSE_MESSAGES.STORAGE.PRESIGN_SUCCESS, {
      key,
      url,
      fields,
      kind: type.kind,
      contentType: type.contentType,
      maxBytes: type.maxBytes,
      expiresIn: CHAT_UPLOAD_TTL_SECONDS,
    });
  }

  /**
   * Step 2: the browser says "it is uploaded". We believe the bucket, not the
   * browser: HeadObject proves existence, size and Content-Type, and the first
   * bytes prove the file is what the extension claims.
   */
  @Post('chat/confirm')
  async confirmChatUpload(
    @Body({ schema: ConfirmChatUploadSchema }) body: ConfirmChatUploadDto,
    @AuthUser() user: User,
  ) {
    const userId = String(user.id);
    const parsed = parseChatUploadKey(userId, body.key);
    if (!parsed) {
      throw new BadRequestException(
        fail(RESPONSE_MESSAGES.STORAGE.UPLOAD_NOT_FOUND),
      );
    }

    const type = resolveChatUploadType(parsed.extension);
    if (!type) {
      throw new BadRequestException(
        fail(RESPONSE_MESSAGES.STORAGE.UPLOAD_UNSUPPORTED_TYPE),
      );
    }

    const head = await this.storage.stat(body.key);
    if (!head) {
      throw new BadRequestException(
        fail(RESPONSE_MESSAGES.STORAGE.UPLOAD_NOT_FOUND),
      );
    }
    if (head.size > type.maxBytes) {
      throw new BadRequestException(
        fail(RESPONSE_MESSAGES.STORAGE.UPLOAD_TOO_LARGE),
      );
    }
    if (head.contentType && head.contentType !== type.contentType) {
      throw new BadRequestException(
        fail(RESPONSE_MESSAGES.STORAGE.UPLOAD_TYPE_MISMATCH),
      );
    }

    const signature = await this.storage.readHead(
      body.key,
      SIGNATURE_HEAD_BYTES,
    );
    if (!matchesFileSignature(parsed.extension, signature)) {
      throw new BadRequestException(
        fail(RESPONSE_MESSAGES.STORAGE.UPLOAD_TYPE_MISMATCH),
      );
    }

    return success(RESPONSE_MESSAGES.STORAGE.CONFIRM_SUCCESS, {
      key: body.key,
      kind: type.kind,
      contentType: type.contentType,
      size: head.size,
    });
  }

  /**
   * Removes an upload the user picked but never sent (removed from the
   * composer, or the send was cancelled). Only a key this user's presign could
   * have produced is accepted, so one user can never delete another user's
   * object. Deleting a key that no longer exists is a no-op, which keeps the
   * call safe to retry.
   */
  @Delete('chat')
  async deleteChatUpload(
    @Body({ schema: ChatUploadKeySchema }) body: ChatUploadKeyDto,
    @AuthUser() user: User,
  ) {
    if (!parseChatUploadKey(String(user.id), body.key)) {
      throw new BadRequestException(
        fail(RESPONSE_MESSAGES.STORAGE.UPLOAD_NOT_FOUND),
      );
    }

    await this.storage.delete(body.key);
    return success(RESPONSE_MESSAGES.STORAGE.DELETE_SUCCESS);
  }

  /** Short-lived GET URLs so the chat can render image attachments. */
  @Post('chat/urls')
  async chatAttachmentUrls(
    @Body({ schema: ChatAttachmentUrlsSchema }) body: ChatAttachmentUrlsDto,
    @AuthUser() user: User,
  ) {
    const userId = String(user.id);
    const urls: Record<string, string> = {};

    await Promise.all(
      body.keys.map(async (key) => {
        if (!parseChatUploadKey(userId, key)) return;
        urls[key] = await this.storage.getSignedUrl(key, 60 * 60);
      }),
    );

    return success(RESPONSE_MESSAGES.STORAGE.URLS_SUCCESS, { urls });
  }
}
