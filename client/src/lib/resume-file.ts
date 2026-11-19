import { RESUME_MAX_BYTES, RESUME_TYPES } from '@screener/shared';
import { formatBytes } from './format';

/** Browsers often report DOCX as empty or octet-stream when Office is not installed. */
const GENERIC_MIME = new Set(['', 'application/octet-stream']);

/**
 * Client-side pre-check (the server re-validates with magic bytes). Returns an error message,
 * or null if the file looks acceptable.
 */
export function validateResumeFile(file: File | null | undefined): string | null {
  if (!file) return 'Please choose your resume (PDF or DOCX).';
  const name = file.name.toLowerCase();
  const type = Object.values(RESUME_TYPES).find((t) => name.endsWith(t.extension));
  if (!type) return 'Only PDF and DOCX files are accepted.';
  if (!GENERIC_MIME.has(file.type) && file.type !== type.mime) {
    return 'This file does not look like a PDF or DOCX document.';
  }
  if (file.size === 0) return 'The file is empty.';
  if (file.size > RESUME_MAX_BYTES) {
    return `The file is ${formatBytes(file.size)}. The maximum size is ${formatBytes(RESUME_MAX_BYTES)}.`;
  }
  return null;
}
