/** The type comes from the file's own bytes; the browser-supplied name and MIME type are not trusted. */
export function sniff(b: Uint8Array): { ext: string; mime: string } | null {
  const has = (sig: number[], at = 0) => sig.every((v, i) => b[at + i] === v);
  if (has([0x25, 0x50, 0x44, 0x46, 0x2d])) return { ext: "pdf", mime: "application/pdf" };
  if (has([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1])) return { ext: "doc", mime: "application/msword" };
  if (has([0x50, 0x4b, 0x03, 0x04]) && Buffer.from(b).includes("word/document.xml")) return { ext: "docx", mime: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" };
  if (has([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return { ext: "png", mime: "image/png" };
  if (has([0xff, 0xd8, 0xff])) return { ext: "jpg", mime: "image/jpeg" };
  if (has([0x52, 0x49, 0x46, 0x46]) && has([0x57, 0x45, 0x42, 0x50], 8)) return { ext: "webp", mime: "image/webp" };
  return null;
}
export const RESUME_TYPES = ["pdf", "doc", "docx"], IMAGE_TYPES = ["png", "jpg", "webp"], MAX_FILE = 5 * 1024 * 1024;
export const safeName = (n: string) => n.replace(/[^\w. -]+/g, "_").replace(/\.{2,}/g, ".").slice(-120) || "file";
