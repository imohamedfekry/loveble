import * as v from 'valibot';

export const ChatRequestSchema = v.object({
  // Empty is legal: the turn may consist of attachments only. The controller
  // rejects a request where both the text and the attachments are empty.
  message: v.optional(
    v.pipe(
      v.string('message must be a string'),
      v.trim(),
      v.maxLength(20_000, 'message cannot exceed 20000 characters'),
    ),
    '',
  ),
  mode: v.optional(v.picklist(['plan', 'build']), 'build'),
  conversationId: v.pipe(
    v.string('conversationId must be a string'),
    v.regex(/^\d{16,19}$/, 'conversationId must be a valid id'),
  ),
  projectId: v.pipe(
    v.string('projectId must be a string'),
    v.regex(/^\d{16,19}$/, 'projectId must be a valid id'),
  ),
  trigger: v.optional(v.picklist(['submit-message', 'regenerate-message'])),
});

export type ChatRequestDto = v.InferOutput<typeof ChatRequestSchema>;
