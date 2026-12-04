import * as v from 'valibot';

import { MAX_SIGNED_URL_KEYS } from '../chat-upload.policy';

const keyField = v.pipe(
  v.string('key must be a string'),
  v.nonEmpty('key is required'),
  v.maxLength(255, 'key is invalid'),
);

/**
 * A file the browser already uploaded and confirmed. Used by both the message
 * endpoint and the dashboard "create project from a prompt" endpoint, so the
 * client can never describe a file's type — only point at a key it owns.
 */
export const ChatAttachmentRefSchema = v.object({
  key: keyField,
  name: v.pipe(
    v.string('Attachment name must be a string'),
    v.nonEmpty('Attachment name is required'),
    v.maxLength(255, 'Attachment name cannot exceed 255 characters'),
  ),
});

export const PresignChatUploadSchema = v.object({
  name: v.pipe(
    v.string('name must be a string'),
    v.nonEmpty('name is required'),
    v.maxLength(255, 'name cannot exceed 255 characters'),
  ),
  size: v.pipe(
    v.number('size must be a number'),
    v.integer('size must be an integer'),
    v.minValue(1, 'size must be greater than zero'),
    v.maxValue(100 * 1024 * 1024, 'size is too large'),
  ),
});

/** The key of a single upload; used to confirm or delete it. */
export const ChatUploadKeySchema = v.object({
  key: keyField,
});

export const ConfirmChatUploadSchema = ChatUploadKeySchema;

export const ChatAttachmentUrlsSchema = v.object({
  keys: v.pipe(
    v.array(keyField, 'keys must be an array'),
    v.minLength(1, 'keys must not be empty'),
    v.maxLength(MAX_SIGNED_URL_KEYS, `at most ${MAX_SIGNED_URL_KEYS} keys`),
  ),
});

export type PresignChatUploadDto = v.InferOutput<
  typeof PresignChatUploadSchema
>;
export type ChatUploadKeyDto = v.InferOutput<typeof ChatUploadKeySchema>;
export type ConfirmChatUploadDto = ChatUploadKeyDto;
export type ChatAttachmentUrlsDto = v.InferOutput<
  typeof ChatAttachmentUrlsSchema
>;
export type ChatAttachmentRefDto = v.InferOutput<
  typeof ChatAttachmentRefSchema
>;
