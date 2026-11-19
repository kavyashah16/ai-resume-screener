import { describe, expect, it } from 'vitest';
import { safeNext } from './use-auth';

describe('safeNext', () => {
  it('allows recruiter-relative paths', () => {
    expect(safeNext('/recruiter/jobs/123?page=2')).toBe('/recruiter/jobs/123?page=2');
  });

  it('rejects open redirects and other paths', () => {
    expect(safeNext('https://evil.test')).toBe('/recruiter/jobs');
    expect(safeNext('//evil.test/recruiter')).toBe('/recruiter/jobs');
    expect(safeNext('/status')).toBe('/recruiter/jobs');
    expect(safeNext(null)).toBe('/recruiter/jobs');
  });
});
