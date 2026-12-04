import { randomUUID } from 'node:crypto';

/**
 * Single source of truth for chat attachments: what can be uploaded, where it
 * lands, how big it may get and how we prove the bytes match the extension.
 *
 * The client never decides any of this. It sends only a file name and size;
 * the server derives the Content-Type from the extension, signs an S3 POST
 * policy that pins that Content-Type and the key, and re-checks the stored
 * object before the message is written.
 */

export type ChatFileKind = 'image' | 'text' | 'document';

export interface ChatUploadType {
  /** Lowercase extension including the dot, e.g. `.png`. */
  extension: string;
  kind: ChatFileKind;
  /** Value forced into the S3 object and into `Content-Type`. */
  contentType: string;
  maxBytes: number;
}

const MB = 1024 * 1024;

export const MAX_CHAT_FILES = 5;
export const CHAT_UPLOAD_TTL_SECONDS = 300;
export const MAX_ATTACHMENT_NAME_LENGTH = 120;
export const MAX_SIGNED_URL_KEYS = 20;

const IMAGE_MAX_BYTES = 10 * MB;
const DOCUMENT_MAX_BYTES = 10 * MB;
const TEXT_MAX_BYTES = 256 * 1024;

export const TEXT_CONTENT_TYPE = 'text/plain; charset=utf-8';

const IMAGE_TYPES: Record<string, string> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
};

const DOCUMENT_TYPES: Record<string, string> = {
  '.pdf': 'application/pdf',
  '.docx':
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
};

/** Source files are read as plain text; no per-format parsing is needed. */
const TEXT_EXTENSIONS = new Set([
  '.txt',
  '.md',
  '.mdx',
  '.csv',
  '.json',
  '.yaml',
  '.yml',
  '.toml',
  '.xml',
  '.html',
  '.css',
  '.scss',
  '.js',
  '.jsx',
  '.ts',
  '.tsx',
  '.py',
  '.go',
  '.rs',
  '.java',
  '.kt',
  '.c',
  '.h',
  '.cpp',
  '.cs',
  '.rb',
  '.php',
  '.sh',
  '.sql',
  '.log',
  '.diff',
  '.patch',
]);

export function fileExtension(name: string): string {
  const base = name.split(/[\\/]/).pop() ?? name;
  const dot = base.lastIndexOf('.');
  if (dot <= 0 || dot === base.length - 1) return '';
  return base.slice(dot).toLowerCase();
}

/**
 * Accepts either a full file name (`report.pdf`) or a bare extension
 * (`.pdf`), because confirm only has the key to work with.
 */
export function resolveChatUploadType(
  nameOrExtension: string,
): ChatUploadType | null {
  const extension = nameOrExtension.startsWith('.')
    ? nameOrExtension.toLowerCase()
    : fileExtension(nameOrExtension);

  if (!extension) return null;

  const image = IMAGE_TYPES[extension];
  if (image) {
    return {
      extension,
      kind: 'image',
      contentType: image,
      maxBytes: IMAGE_MAX_BYTES,
    };
  }

  const document = DOCUMENT_TYPES[extension];
  if (document) {
    return {
      extension,
      kind: 'document',
      contentType: document,
      maxBytes: DOCUMENT_MAX_BYTES,
    };
  }

  if (TEXT_EXTENSIONS.has(extension)) {
    return {
      extension,
      kind: 'text',
      contentType: TEXT_CONTENT_TYPE,
      maxBytes: TEXT_MAX_BYTES,
    };
  }

  return null;
}

/** Keys are browser-visible, so they carry no name the user chose. */
export function chatUploadPrefix(userId: string): string {
  return `chat/${userId}/`;
}

export function createChatUploadKey(userId: string, extension: string): string {
  return `${chatUploadPrefix(userId)}${randomUUID()}${extension}`;
}

const UUID_PATTERN =
  '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';

/**
 * Returns the extension when `key` is exactly a key this user's presign could
 * have produced. Anything else (another user's prefix, nested paths, dots in
 * the wrong place) is treated as "not found" so the endpoint is not an oracle.
 */
export function parseChatUploadKey(
  userId: string,
  key: string,
): { extension: string } | null {
  // userId is a snowflake (digits only); keep the guard in case that changes.
  if (!/^[0-9]+$/.test(userId)) return null;

  const match = new RegExp(
    `^chat/${userId}/${UUID_PATTERN}(\\.[a-z0-9]{1,8})$`,
  ).exec(key);

  return match ? { extension: match[1] } : null;
}

export function sanitizeAttachmentName(name: string): string {
  const base = name.split(/[\\/]/).pop() ?? '';
  const clean = base
    .replace(/[\u0000-\u001f\u007f]/g, '')
    .trim()
    .slice(0, MAX_ATTACHMENT_NAME_LENGTH);

  return clean || 'file';
}

function asciiAt(head: Uint8Array, offset: number, expected: string): boolean {
  if (head.length < offset + expected.length) return false;

  for (let i = 0; i < expected.length; i += 1) {
    if (head[offset + i] !== expected.charCodeAt(i)) return false;
  }

  return true;
}

/**
 * Container check for the first bytes of the object.
 *
 * `.docx` is a ZIP, so `PK\x03\x04` plus the extraction step is the strongest
 * cheap check: a renamed xlsx/pptx passes this and then fails to parse, which
 * is handled as "unreadable" rather than executed. Text files have no
 * signature; a NUL byte in the head marks them binary at read time.
 */
export function matchesFileSignature(
  extension: string,
  head: Uint8Array,
): boolean {
  switch (extension) {
    case '.png':
      return (
        head.length >= 8 &&
        head[0] === 0x89 &&
        head[1] === 0x50 &&
        head[2] === 0x4e &&
        head[3] === 0x47 &&
        head[4] === 0x0d &&
        head[5] === 0x0a &&
        head[6] === 0x1a &&
        head[7] === 0x0a
      );
    case '.jpg':
    case '.jpeg':
      return head.length >= 3 && head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff;
    case '.gif':
      return asciiAt(head, 0, 'GIF8');
    case '.webp':
      return asciiAt(head, 0, 'RIFF') && asciiAt(head, 8, 'WEBP');
    case '.pdf':
      return asciiAt(head, 0, '%PDF-');
    case '.docx':
      return (
        head.length >= 4 &&
        head[0] === 0x50 &&
        head[1] === 0x4b &&
        head[2] === 0x03 &&
        head[3] === 0x04
      );
    default:
      return true;
  }
}
