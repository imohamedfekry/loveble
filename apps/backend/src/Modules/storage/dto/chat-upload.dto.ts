import * as v from 'valibot';

import { MAX_SIGNED_URL_KEYS } from '../chat-upload.policy';

const keyField = v.pipe(
  v.string('key must be a string'),
  v.nonEmpty('key is required'),
  v.maxLength(255, 'key is invalid'),
);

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

export const ConfirmChatUploadSchema = v.object({
  key: keyField,
});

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
export type ConfirmChatUploadDto = v.InferOutput<
  typeof ConfirmChatUploadSchema
>;
export type ChatAttachmentUrlsDto = v.InferOutput<
  typeof ChatAttachmentUrlsSchema
>;
