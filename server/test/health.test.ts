import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { errorResponseSchema, healthResponseSchema } from '@screener/shared';
import type { HealthChecks } from '../src/services/health-service.js';
import { buildTestApp, TEST_CLIENT_ORIGIN, useTestDb } from './helpers/test-app.js';

const { db } = useTestDb();

function appWith(healthChecks: HealthChecks = {}) {
  return buildTestApp(db, { healthChecks });
}

describe('GET /api/health', () => {
  it('returns 200 when every dependency is healthy', async () => {
    const res = await request(
      appWith({ postgres: () => Promise.resolve(1), redis: () => Promise.resolve('PONG') }),
    ).get('/api/health');

    expect(res.status).toBe(200);
    const body = healthResponseSchema.parse(res.body);
    expect(body.status).toBe('ok');
    expect(body.checks).toEqual({ postgres: 'ok', redis: 'ok' });
  });

  it('returns 503 and names the failing dependency', async () => {
    const res = await request(
      appWith({
        postgres: () => Promise.resolve(1),
        redis: () => Promise.reject(new Error('down')),
      }),
    ).get('/api/health');

    expect(res.status).toBe(503);
    const body = healthResponseSchema.parse(res.body);
    expect(body.status).toBe('degraded');
    expect(body.checks).toEqual({ postgres: 'ok', redis: 'error' });
  });

  it('sets security headers and allows CORS for the client origin only', async () => {
    const res = await request(appWith()).get('/api/health').set('Origin', TEST_CLIENT_ORIGIN);
    expect(res.headers['access-control-allow-origin']).toBe(TEST_CLIENT_ORIGIN);
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['x-powered-by']).toBeUndefined();

    const other = await request(appWith()).get('/api/health').set('Origin', 'https://evil.test');
    // The configured origin is always sent, never the caller's, so browsers block foreign origins.
    expect(other.headers['access-control-allow-origin']).toBe(TEST_CLIENT_ORIGIN);
    expect(other.headers['access-control-allow-credentials']).toBe('true');
  });
});

describe('error handling', () => {
  it('returns the standard error shape for unknown routes', async () => {
    const res = await request(appWith()).get('/api/nope');
    expect(res.status).toBe(404);
    expect(errorResponseSchema.parse(res.body).error.code).toBe('NOT_FOUND');
  });

  it('returns 400 BAD_REQUEST for malformed JSON', async () => {
    const res = await request(appWith())
      .post('/api/health')
      .set('Content-Type', 'application/json')
      .send('{"broken":');
    expect(res.status).toBe(400);
    expect(errorResponseSchema.parse(res.body).error.code).toBe('BAD_REQUEST');
  });
});
