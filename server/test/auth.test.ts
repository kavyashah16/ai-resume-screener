import { errorResponseSchema, type UserDto } from '@screener/shared';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { buildTestApp, useTestDb } from './helpers/test-app.js';

const { db } = useTestDb();
const app = buildTestApp(db);

const creds = {
  name: 'Ada Recruiter',
  email: 'Ada@Example.com ',
  password: 'correct-horse-battery',
};

function sessionCookie(res: request.Response): string | undefined {
  const raw = res.headers['set-cookie'] as unknown as string[] | undefined;
  return raw?.find((c) => c.startsWith('rs_session='));
}

describe('auth', () => {
  it('registers, sets an httpOnly cookie, and normalizes the email', async () => {
    const res = await request(app).post('/api/auth/register').send(creds);
    expect(res.status).toBe(201);
    const { user } = res.body as { user: UserDto & { passwordHash?: string } };
    expect(user).toMatchObject({ name: 'Ada Recruiter', email: 'ada@example.com' });
    expect(user.passwordHash).toBeUndefined();

    const cookie = sessionCookie(res);
    expect(cookie).toMatch(/HttpOnly/i);
    expect(cookie).toMatch(/SameSite=Lax/i);
    expect(cookie).toMatch(/Path=\/api/);
  });

  it('rejects a duplicate email with 409', async () => {
    await request(app).post('/api/auth/register').send(creds).expect(201);
    const res = await request(app)
      .post('/api/auth/register')
      .send({ ...creds, email: 'ADA@example.com' });
    expect(res.status).toBe(409);
    expect(errorResponseSchema.parse(res.body).error.code).toBe('CONFLICT');
  });

  it('validates input', async () => {
    const res = await request(app)
      .post('/api/auth/register')
      .send({ name: '', email: 'nope', password: 'short' });
    expect(res.status).toBe(400);
    const body = errorResponseSchema.parse(res.body);
    expect(body.error.code).toBe('VALIDATION_ERROR');
  });

  it('logs in, returns /me, and logs out', async () => {
    await request(app).post('/api/auth/register').send(creds).expect(201);

    const agent = request.agent(app);
    await agent
      .post('/api/auth/login')
      .send({ email: 'ada@example.com', password: creds.password })
      .expect(200);

    const me = await agent.get('/api/auth/me').expect(200);
    expect((me.body as { user: UserDto }).user.email).toBe('ada@example.com');

    await agent.post('/api/auth/logout').expect(204);
    await agent.get('/api/auth/me').expect(401);
  });

  it('returns the same 401 for a wrong password and an unknown email', async () => {
    await request(app).post('/api/auth/register').send(creds).expect(201);

    const wrongPassword = await request(app)
      .post('/api/auth/login')
      .send({ email: 'ada@example.com', password: 'wrong-password' });
    const unknownEmail = await request(app)
      .post('/api/auth/login')
      .send({ email: 'nobody@example.com', password: 'wrong-password' });

    expect(wrongPassword.status).toBe(401);
    expect(unknownEmail.status).toBe(401);
    expect(wrongPassword.body).toEqual(unknownEmail.body);
  });

  it('rejects requests without a valid session', async () => {
    await request(app).get('/api/auth/me').expect(401);
    await request(app).get('/api/auth/me').set('Cookie', 'rs_session=garbage').expect(401);
  });
});
