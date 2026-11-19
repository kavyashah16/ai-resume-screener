import { sql } from 'drizzle-orm';
import type { Express, RequestHandler } from 'express';
import pg from 'pg';
import request from 'supertest';
import { afterAll, beforeEach, inject } from 'vitest';
import { createApp, type AppDeps } from '../../src/app.js';
import { createDb, type Db } from '../../src/db/client.js';
import { TokenService } from '../../src/lib/jwt.js';
import { createLogger } from '../../src/lib/logger.js';
import { FakeQueue } from './fake-queue.js';
import { MemoryStorage } from './memory-storage.js';

export const TEST_CLIENT_ORIGIN = 'http://localhost:5173';
export const testLogger = createLogger({ level: 'silent' });
export const passThrough: RequestHandler = (_req, _res, next) => next();

/**
 * One pool per test file, truncated before each test. Call at the top level of a test file.
 */
export function useTestDb(): { db: Db; pool: pg.Pool } {
  const pool = new pg.Pool({ connectionString: inject('testDatabaseUrl'), max: 5 });
  const db = createDb(pool);

  beforeEach(async () => {
    await db.execute(sql`truncate table applications, jobs, users restart identity cascade`);
  });
  afterAll(async () => {
    await pool.end();
  });

  return { db, pool };
}

export function buildTestApp(db: Db, overrides: Partial<AppDeps> = {}): Express {
  return createApp({
    logger: testLogger,
    config: { clientOrigin: TEST_CLIENT_ORIGIN, cookieSecure: false, trustProxy: 0 },
    db,
    tokens: new TokenService('test-secret-that-is-at-least-32-characters', 3600),
    storage: new MemoryStorage(),
    resumeQueue: new FakeQueue(),
    healthChecks: {},
    rateLimiters: { auth: passThrough, apply: passThrough, status: passThrough },
    ...overrides,
  });
}

let counter = 0;

/** Registers a recruiter and returns a cookie-carrying agent. */
export async function loggedInAgent(app: Express, name = 'Recruiter') {
  counter += 1;
  const agent = request.agent(app);
  const email = `recruiter${counter}-${Date.now()}@example.com`;
  const res = await agent
    .post('/api/auth/register')
    .send({ name, email, password: 'correct-horse-battery' });
  if (res.status !== 201)
    throw new Error(`register failed: ${res.status} ${JSON.stringify(res.body)}`);
  return { agent, email, userId: (res.body as { user: { id: string } }).user.id };
}
