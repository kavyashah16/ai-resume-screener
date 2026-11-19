import path from 'node:path';
import { RESUME_TYPES, type ResumeType } from '@screener/shared';

const PDF_MAGIC = Buffer.from('%PDF-');
const ZIP_MAGIC = Buffer.from([0x50, 0x4b, 0x03, 0x04]);
/** ZIP entry names are stored uncompressed, so a DOCX always contains this byte sequence. */
const DOCX_MARKER = Buffer.from('word/document.xml');

/** Detects the real file type from magic bytes. Ignores the name and declared MIME type. */
export function detectResumeType(data: Buffer): ResumeType | null {
  if (data.subarray(0, PDF_MAGIC.length).equals(PDF_MAGIC)) return 'pdf';
  if (data.subarray(0, ZIP_MAGIC.length).equals(ZIP_MAGIC) && data.includes(DOCX_MARKER)) {
    return 'docx';
  }
  return null;
}

/** Browsers sometimes send these for DOCX when no Office app is installed. */
const GENERIC_MIME_TYPES = new Set(['', 'application/octet-stream']);

export type ResumeValidation = { ok: true; type: ResumeType } | { ok: false; reason: string };

/**
 * A resume is accepted when the magic bytes, the file extension and the declared MIME type all
 * agree. A generic declared MIME type is tolerated because the magic bytes are authoritative.
 */
export function validateResume(file: {
  buffer: Buffer;
  originalname: string;
  mimetype: string;
}): ResumeValidation {
  if (file.buffer.length === 0) return { ok: false, reason: 'The file is empty' };

  const detected = detectResumeType(file.buffer);
  if (!detected) return { ok: false, reason: 'Only PDF and DOCX files are accepted' };

  const expected = RESUME_TYPES[detected];
  const ext = path.extname(file.originalname).toLowerCase();
  if (ext !== expected.extension) {
    return { ok: false, reason: `File extension does not match its contents (${detected})` };
  }
  if (!GENERIC_MIME_TYPES.has(file.mimetype) && file.mimetype !== expected.mime) {
    return { ok: false, reason: 'File type does not match its contents' };
  }
  return { ok: true, type: detected };
}

/** A display-safe original filename: basename only, no control chars, bounded length. */
export function sanitizeFilename(name: string): string {
  // eslint-disable-next-line no-control-regex
  const base = path.basename(name.replace(/\\/g, '/')).replace(/[\u0000-\u001f\u007f"]/g, '');
  return (base || 'resume').slice(0, 200);
}

export function mimeTypeFor(type: ResumeType): string {
  return RESUME_TYPES[type].mime;
}

export function resumeTypeFromPath(p: string): ResumeType | null {
  const ext = path.extname(p).toLowerCase();
  if (ext === RESUME_TYPES.pdf.extension) return 'pdf';
  if (ext === RESUME_TYPES.docx.extension) return 'docx';
  return null;
}
