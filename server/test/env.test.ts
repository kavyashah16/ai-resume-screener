import { describe, expect, it } from 'vitest';
import { parseEnv } from '../src/config/env.js';

const base = {
  DATABASE_URL: 'postgres://u:p@localhost:5433/db',
  REDIS_URL: 'redis://localhost:6380',
  JWT_SECRET: 'x'.repeat(32),
};

describe('parseEnv', () => {
  it('applies defaults', () => {
    const env = parseEnv(base);
    expect(env.PORT).toBe(4000);
    expect(env.GEMINI_EMBEDDING_DIMENSIONS).toBe(768);
    expect(env.WORKER_CONCURRENCY).toBe(2);
  });

  it('treats empty strings as unset', () => {
    expect(parseEnv({ ...base, GEMINI_API_KEY: '' }).GEMINI_API_KEY).toBeUndefined();
  });

  it('rejects missing required vars with a readable message', () => {
    expect(() => parseEnv({})).toThrow(/DATABASE_URL/);
  });

  it('rejects embedding dimensions outside 128-3072', () => {
    expect(() => parseEnv({ ...base, GEMINI_EMBEDDING_DIMENSIONS: '64' })).toThrow(
      /GEMINI_EMBEDDING_DIMENSIONS/,
    );
  });
});
