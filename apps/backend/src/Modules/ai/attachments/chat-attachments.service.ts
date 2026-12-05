import { Injectable } from '@nestjs/common';

import { StorageService } from 'src/Modules/storage/storage.service';
import { resolveChatUploadType } from 'src/Modules/storage/chat-upload.policy';
import type { ChatFileKind } from 'src/Modules/storage/chat-upload.policy';
import { extractAttachmentText } from './extractors';

/** A file part as written on a user message (see conversations service). */
export interface ChatFilePart {
  type: 'file';
  key: string;
  name: string;
  mediaType: string;
  kind: ChatFileKind;
}

export interface ChatImagePart {
  type: 'image';
  image: string;
  mediaType: string;
}

export interface ChatAttachmentInput {
  /** One `<file …>` block per readable attachment, ready to prepend. */
  text: string;
  /** Images as data URLs: providers need the bytes, not a signed link. */
  images: ChatImagePart[];
  names: string[];
}

const MAX_TEXT_CHARS_PER_FILE = 200_000;
const MAX_TEXT_CHARS_TOTAL = 400_000;

const ATTACHMENT_HEADER =
  'The user attached the following file(s) to this message. Read them before answering; never guess their contents.';

/**
 * Reads the file parts the server itself wrote on the last user message and
 * turns them into agent input. Nothing here trusts the request body: the keys
 * come from Postgres, and the media type is re-derived from the key.
 */
export function filePartsFromMessageParts(parts: unknown): ChatFilePart[] {
  if (!Array.isArray(parts)) return [];

  return parts.filter((part): part is ChatFilePart => {
    if (!part || typeof part !== 'object') return false;
    const candidate = part as Partial<ChatFilePart>;
    return (
      candidate.type === 'file' &&
      typeof candidate.key === 'string' &&
      typeof candidate.name === 'string'
    );
  });
}

@Injectable()
export class ChatAttachmentsService {
  constructor(private readonly storage: StorageService) {}

  async build(parts: ChatFilePart[]): Promise<ChatAttachmentInput> {
    if (parts.length === 0) {
      return { text: '', images: [], names: [] };
    }

    const blocks: string[] = [];
    const images: ChatImagePart[] = [];
    const names: string[] = [];
    let remaining = MAX_TEXT_CHARS_TOTAL;

    for (const part of parts) {
      const type = resolveChatUploadType(part.key);
      if (!type) continue;

      const name = part.name.replace(/"/g, "'");
      names.push(name);

      let bytes: Uint8Array | null = null;
      try {
        bytes = await this.storage.downloadCapped(part.key, type.maxBytes);
      } catch {
        bytes = null;
      }

      if (!bytes) {
        blocks.push(`<file name="${name}" unreadable="true"/>`);
        continue;
      }

      if (type.kind === 'image') {
        images.push({
          type: 'image',
          image: `data:${type.contentType};base64,${Buffer.from(bytes).toString('base64')}`,
          mediaType: type.contentType,
        });
        continue;
      }

      const text = await extractAttachmentText(type.extension, bytes);
      if (!text.trim()) {
        blocks.push(`<file name="${name}" unreadable="true"/>`);
        continue;
      }

      const budget = Math.min(MAX_TEXT_CHARS_PER_FILE, remaining);
      if (budget <= 0) {
        blocks.push(`<file name="${name}" unreadable="true"/>`);
        continue;
      }

      const slice = text.slice(0, budget);
      remaining -= slice.length;
      const truncated = slice.length < text.length ? '\n[… truncated]' : '';

      blocks.push(
        `<file name="${name}" type="${type.contentType}">\n${slice}${truncated}\n</file>`,
      );
    }

    return {
      text: blocks.length > 0 ? `${ATTACHMENT_HEADER}\n\n${blocks.join('\n\n')}` : '',
      images,
      names,
    };
  }
}
