import { RESUME_MAX_BYTES } from '@screener/shared';
import { describe, expect, it } from 'vitest';
import { validateResumeFile } from './resume-file';

const DOCX = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

function file(name: string, type: string, size = 1000): File {
  const f = new File(['x'], name, { type });
  Object.defineProperty(f, 'size', { value: size });
  return f;
}

describe('validateResumeFile', () => {
  it('accepts PDF and DOCX', () => {
    expect(validateResumeFile(file('cv.pdf', 'application/pdf'))).toBeNull();
    expect(validateResumeFile(file('CV.DOCX', DOCX))).toBeNull();
    expect(validateResumeFile(file('cv.docx', ''))).toBeNull();
  });

  it('requires a file', () => {
    expect(validateResumeFile(null)).toMatch(/choose/);
  });

  it('rejects other types and mismatched MIME types', () => {
    expect(validateResumeFile(file('cv.doc', 'application/msword'))).toMatch(/Only PDF and DOCX/);
    expect(validateResumeFile(file('photo.png', 'image/png'))).toMatch(/Only PDF and DOCX/);
    expect(validateResumeFile(file('cv.pdf', 'image/png'))).toMatch(/does not look like/);
  });

  it('enforces the 5 MB limit and rejects empty files', () => {
    expect(validateResumeFile(file('cv.pdf', 'application/pdf', RESUME_MAX_BYTES))).toBeNull();
    expect(validateResumeFile(file('cv.pdf', 'application/pdf', RESUME_MAX_BYTES + 1))).toMatch(
      /maximum size is 5\.0 MB/,
    );
    expect(validateResumeFile(file('cv.pdf', 'application/pdf', 0))).toMatch(/empty/);
  });
});
