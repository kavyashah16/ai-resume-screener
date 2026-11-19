import { describe, expect, it } from 'vitest';
import {
  extractResumeText,
  normalizeText,
  ResumeExtractionError,
} from '../src/worker/extract-text.js';
import { makeDocx, makePdf, SAMPLE_RESUME_LINES } from './helpers/fixtures.js';

describe('extractResumeText', () => {
  it('extracts text from a PDF', async () => {
    const text = await extractResumeText(makePdf(SAMPLE_RESUME_LINES), 'pdf');
    expect(text).toContain('Jordan Example - Backend Engineer');
    expect(text).toContain('Kubernetes in production');
    expect(text).not.toMatch(/-- \d+ of \d+ --/);
  });

  it('extracts text from a DOCX', async () => {
    const text = await extractResumeText(makeDocx(SAMPLE_RESUME_LINES), 'docx');
    expect(text).toContain('PostgreSQL schemas');
  });

  it('fails clearly on a PDF without a text layer (scanned)', async () => {
    await expect(extractResumeText(makePdf([]), 'pdf')).rejects.toThrow(/scanned/);
    await expect(extractResumeText(makePdf([]), 'pdf')).rejects.toBeInstanceOf(
      ResumeExtractionError,
    );
  });

  it('fails clearly on a PDF with almost no text', async () => {
    await expect(extractResumeText(makePdf(['Resume']), 'pdf')).rejects.toBeInstanceOf(
      ResumeExtractionError,
    );
  });

  it('fails clearly on an empty DOCX and on corrupt files', async () => {
    await expect(extractResumeText(makeDocx([]), 'docx')).rejects.toBeInstanceOf(
      ResumeExtractionError,
    );
    await expect(
      extractResumeText(Buffer.from('%PDF-1.4 garbage garbage'), 'pdf'),
    ).rejects.toBeInstanceOf(ResumeExtractionError);
    await expect(
      extractResumeText(Buffer.from('PK\x03\x04 garbage'), 'docx'),
    ).rejects.toBeInstanceOf(ResumeExtractionError);
  });
});

describe('normalizeText', () => {
  it('strips NUL bytes and collapses whitespace', () => {
    expect(normalizeText('a\u0000b  \t c d\r\n\r\n\r\n\r\ne ')).toBe('ab c d\n\ne');
  });
});
