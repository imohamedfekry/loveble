/**
 * Image detection shared by the composer and the attachment list. `File.type`
 * is not always populated (some drag-and-drop sources and OS file pickers send
 * an empty MIME type), so fall back to the extension. The server still decides
 * the real content type; this only picks the local preview.
 */
const IMAGE_EXTENSIONS = new Set([".png", ".jpg", ".jpeg", ".webp", ".gif"]);

export function isImageFile(file: File): boolean {
  if (file.type.startsWith("image/")) return true;

  const dot = file.name.lastIndexOf(".");
  return dot > 0 && IMAGE_EXTENSIONS.has(file.name.slice(dot).toLowerCase());
}
