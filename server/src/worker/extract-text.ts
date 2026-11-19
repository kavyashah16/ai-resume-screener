import type { ResumeType } from '@screener/shared';
import mammoth from 'mammoth';
import { PDFParse } from 'pdf-parse';
import { pipelineConfig } from '../config/pipeline.js';

/** The file cannot yield usable text. Permanent: retrying will not help. */
export class ResumeExtractionError extends Error {
  constructor(message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.name = 'ResumeExtractionError';
  }
}

/** Collapses whitespace and removes characters Postgres text columns cannot store. */
export function normalizeText(text: string): string {
  return (
    text
      // eslint-disable-next-line no-control-regex
      .replace(/\u0000/g, '')
      .replace(/\r\n?/g, '\n')
      // Spaces, tabs and non-breaking spaces (U+00A0) collapse to one space.
      .replace(/[ \t\f\v\u00a0]+/g, ' ')
      .replace(/ *\n */g, '\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim()
  );
}

async function extractPdf(data: Buffer): Promise<string> {
  // pdfjs may transfer (detach) the buffer it is given, so pass a copy.
  const parser = new PDFParse({ data: new Uint8Array(data) });
  try {
    const result = await parser.getText();
    return result.text;
  } catch (err) {
    throw new ResumeExtractionError('The PDF could not be read (it may be corrupt or encrypted)', {
      cause: err,
    });
  } finally {
    await parser.destroy().catch(() => undefined);
  }
}

async function extractDocx(data: Buffer): Promise<string> {
  try {
    const result = await mammoth.extractRawText({ buffer: data });
    return result.value;
  } catch (err) {
    throw new ResumeExtractionError('The DOCX file could not be read', { cause: err });
  }
}

export async function extractResumeText(data: Buffer, type: ResumeType): Promise<string> {
  const raw = type === 'pdf' ? await extractPdf(data) : await extractDocx(data);
  // pdf-parse appends page separators like "-- 1 of 2 --"; drop them before measuring.
  const text = normalizeText(raw.replace(/^-- \d+ of \d+ --$/gm, ''));

  if (text.replace(/\s/g, '').length < pipelineConfig.minResumeChars) {
    throw new ResumeExtractionError(
      type === 'pdf'
        ? 'No readable text found in the PDF. It may be a scanned image; a text-based PDF or DOCX is required.'
        : 'The DOCX file contains no readable text.',
    );
  }
  return text;
}
