import { errorResponseSchema } from '@screener/shared';
import { Redis } from 'ioredis';
import request from 'supertest';
import { afterAll, describe, expect, it } from 'vitest';
import { createRateLimiters, redisStoreFactory } from '../src/middleware/rate-limit.js';
import { buildTestApp, testLogger, useTestDb } from './helpers/test-app.js';

const { db } = useTestDb();
const tight = {
  auth: { windowMs: 60_000, limit: 2 },
  apply: { windowMs: 60_000, limit: 2 },
  status: { windowMs: 60_000, limit: 2 },
};

describe('rate limiting', () => {
  it('returns 429 RATE_LIMITED with the standard error shape (auth + status)', async () => {
    const app = buildTestApp(db, {
      rateLimiters: createRateLimiters({
        storeFactory: undefined,
        logger: testLogger,
        overrides: tight,
      }),
    });
    const login = () =>
      request(app).post('/api/auth/login').send({ email: 'a@example.com', password: 'x' });
    await login().expect(401);
    await login().expect(401);
    const limited = await login().expect(429);
    expect(errorResponseSchema.parse(limited.body).error.code).toBe('RATE_LIMITED');
    expect(limited.headers.ratelimit).toBeDefined();

    const status = () =>
      request(app)
        .post('/api/public/applications/status')
        .send({ applicationId: crypto.randomUUID(), email: 'a@example.com' });
    await status().expect(404);
    await status().expect(404);
    await status().expect(429);
  });

  describe('with the Redis store', () => {
    const url = process.env.REDIS_URL;
    const redis = url ? new Redis(url, { maxRetriesPerRequest: 1, lazyConnect: true }) : undefined;
    afterAll(async () => {
      await redis?.quit().catch(() => undefined);
    });

    it.skipIf(!redis)('shares counters through Redis', async () => {
      await redis!.connect();
      // Isolate from other runs.
      const keys = await redis!.keys('rl:apply:*');
      if (keys.length) await redis!.del(...keys);

      const limiters = () =>
        createRateLimiters({
          storeFactory: redisStoreFactory(redis!),
          logger: testLogger,
          overrides: tight,
        });
      // Two separate app instances (like two API replicas) share the same counter.
      const a = buildTestApp(db, { rateLimiters: limiters() });
      const b = buildTestApp(db, { rateLimiters: limiters() });
      const apply = (app: typeof a) =>
        request(app).post(`/api/public/jobs/${crypto.randomUUID()}/apply`).field('name', 'x');

      // Field validation fails (400) before the limit is hit; only the third request is limited.
      expect((await apply(a)).status).not.toBe(429);
      expect((await apply(b)).status).not.toBe(429);
      await apply(a).expect(429);
    });
  });
});
