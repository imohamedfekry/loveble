import mammoth from 'mammoth';
import { PDFParse } from 'pdf-parse';

/** A 500-page PDF would cost more tokens than the answer is worth. */
const MAX_PDF_PAGES = 50;

const UTF8 = new TextDecoder('utf-8');

/**
 * Text/code attachments are accepted by extension, not by content sniffing, so
 * a binary renamed to `.txt` is detected here instead of being fed to the model
 * as a wall of replacement characters.
 */
function looksBinary(bytes: Uint8Array): boolean {
  const head = bytes.subarray(0, Math.min(bytes.length, 512));

  for (const byte of head) {
    if (byte === 0) return true;
  }

  return false;
}

export function extractPlainText(bytes: Uint8Array): string {
  if (looksBinary(bytes)) return '';
  return UTF8.decode(bytes);
}

export async function extractPdfText(bytes: Uint8Array): Promise<string> {
  const parser = new PDFParse({ data: bytes });

  try {
    const result = await parser.getText({ first: MAX_PDF_PAGES });
    return result.text ?? '';
  } finally {
    await parser.destroy().catch(() => undefined);
  }
}

export async function extractDocxText(bytes: Uint8Array): Promise<string> {
  const { value } = await mammoth.extractRawText({
    buffer: Buffer.from(bytes),
  });

  return value ?? '';
}

/**
 * Never throws: an unreadable attachment must not fail the whole turn. An
 * empty result is reported to the agent as `unreadable="true"` so it can ask
 * the user for the content instead of inventing it.
 */
export async function extractAttachmentText(
  extension: string,
  bytes: Uint8Array,
): Promise<string> {
  try {
    switch (extension) {
      case '.pdf':
        return await extractPdfText(bytes);
      case '.docx':
        return await extractDocxText(bytes);
      default:
        return extractPlainText(bytes);
    }
  } catch {
    return '';
  }
}
