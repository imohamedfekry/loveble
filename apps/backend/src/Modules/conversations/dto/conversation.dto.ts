import * as v from 'valibot';

import { MAX_CHAT_FILES } from 'src/Modules/storage/chat-upload.policy';

const titleField = v.pipe(
  v.string('Title must be a string'),
  v.nonEmpty('Title is required'),
  v.maxLength(255, 'Title cannot exceed 255 characters'),
);

/** A file the browser already uploaded and confirmed (see storage module). */
const MessageAttachmentSchema = v.object({
  key: v.pipe(
    v.string('Attachment key must be a string'),
    v.nonEmpty('Attachment key is required'),
    v.maxLength(255, 'Attachment key is invalid'),
  ),
  name: v.pipe(
    v.string('Attachment name must be a string'),
    v.nonEmpty('Attachment name is required'),
    v.maxLength(255, 'Attachment name cannot exceed 255 characters'),
  ),
});

export const UpdateConversationSchema = v.object({
  title: v.optional(titleField),
});

export const CreateMessageSchema = v.pipe(
  v.object({
    // Empty is allowed when the turn carries attachments, so "send a
    // screenshot with no caption" is a valid message.
    content: v.pipe(
      v.string('Content must be a string'),
      v.maxLength(20_000, 'Content cannot exceed 20000 characters'),
    ),
    attachments: v.optional(
      v.pipe(
        v.array(MessageAttachmentSchema, 'attachments must be an array'),
        v.maxLength(MAX_CHAT_FILES, `at most ${MAX_CHAT_FILES} attachments`),
      ),
    ),
  }),
  v.check(
    (input) =>
      input.content.trim().length > 0 || (input.attachments?.length ?? 0) > 0,
    'Provide a message or at least one attachment',
  ),
);

// A completed assistant turn. Unlike a user message it may have no text when
// the model ended on a tool call (e.g. it hit its step cap) — as long as it
// carries parts, the produced artifacts/tool calls must still be persisted.
export const CreateAssistantMessageSchema = v.pipe(
  v.object({
    content: v.optional(v.string('Content must be a string')),
    parts: v.optional(v.array(v.any())),
  }),
  v.check(
    (value) =>
      (value.content?.trim().length ?? 0) > 0 || (value.parts?.length ?? 0) > 0,
    'Provide message content or parts',
  ),
);

// Sent when generation is stopped: the (optional) partial assistant text plus
// the system marker are persisted together in a single request.
export const StopMessageSchema = v.object({
  content: v.optional(v.string('Content must be a string')),
  parts: v.optional(v.array(v.any())),
});

export const UpdateMessageSchema = v.object({
  status: v.optional(
    v.picklist(['processing', 'completed', 'canceled'], 'Invalid status'),
  ),
  content: v.optional(
    v.pipe(
      v.string('Content must be a string'),
      v.nonEmpty('Content is required'),
    ),
  ),
});

export type UpdateConversationDto = v.InferOutput<
  typeof UpdateConversationSchema
>;
export type CreateMessageDto = v.InferOutput<typeof CreateMessageSchema>;
export type CreateAssistantMessageDto = v.InferOutput<
  typeof CreateAssistantMessageSchema
>;
export type StopMessageDto = v.InferOutput<typeof StopMessageSchema>;
export type UpdateMessageDto = v.InferOutput<typeof UpdateMessageSchema>;
