/**
 * Resume type detection by content, never by name or browser MIME type,
 * and a filename sanitiser for display.
 */

export type ResumeType = "pdf" | "doc" | "docx";

export const CONTENT_TYPES: Record<ResumeType, string> = {
  pdf: "application/pdf",
  doc: "application/msword",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
};

function startsWith(bytes: Uint8Array, sig: number[]): boolean {
  return sig.every((b, i) => bytes[i] === b);
}

function contains(bytes: Uint8Array, needle: string): boolean {
  const n = new TextEncoder().encode(needle);
  outer: for (let i = 0; i <= bytes.length - n.length; i++) {
    for (let j = 0; j < n.length; j++) if (bytes[i + j] !== n[j]) continue outer;
    return true;
  }
  return false;
}

/** The type the bytes really are, or null when they are not a PDF, DOC or DOCX. */
export function detectResumeType(bytes: Uint8Array): ResumeType | null {
  if (startsWith(bytes, [0x25, 0x50, 0x44, 0x46, 0x2d])) return "pdf"; // %PDF-
  if (startsWith(bytes, [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1])) return "doc";
  if (startsWith(bytes, [0x50, 0x4b, 0x03, 0x04]) && contains(bytes, "[Content_Types].xml") && contains(bytes, "word/"))
    return "docx";
  return null;
}

export function extensionOf(name: string): string {
  const m = /\.([A-Za-z0-9]+)$/.exec(name);
  return m ? m[1].toLowerCase() : "";
}

/** The extension must belong to the same family as the content. */
export function extensionMatches(ext: string, type: ResumeType): boolean {
  return ext === type;
}

/** Safe display name: base name, plain characters, detected extension. */
export function sanitizeFilename(name: string, type: ResumeType): string {
  const base = name.split(/[\\/]/).pop() ?? "";
  let clean = base
    .normalize("NFKC")
    .replace(/[\u0000-\u001f\u007f]/g, "")
    .replace(/\.[A-Za-z0-9]+$/, "")
    .replace(/[^A-Za-z0-9._ -]/g, "_")
    .replace(/_+/g, "_")
    .replace(/^[.\s]+|[.\s]+$/g, "")
    .slice(0, 100);
  if (!clean) clean = "resume";
  return `${clean}.${type}`;
}
