import type { JobDto, Paginated, PublicJobDto } from '@screener/shared';
import { eq } from 'drizzle-orm';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { applications, jobs } from '../src/db/schema.js';
import { MemoryStorage } from './helpers/memory-storage.js';
import { buildTestApp, loggedInAgent, useTestDb } from './helpers/test-app.js';

const { db } = useTestDb();
const storage = new MemoryStorage();
const app = buildTestApp(db, { storage });

const jobInput = {
  title: 'Senior Backend Engineer',
  description: 'Build and run our TypeScript APIs.',
  requirements: '- 5+ years Node.js\n- PostgreSQL\n- Kubernetes in production',
};

describe('recruiter jobs CRUD', () => {
  it('requires auth', async () => {
    await request(app).get('/api/jobs').expect(401);
    await request(app).post('/api/jobs').send(jobInput).expect(401);
  });

  it('creates, lists, reads, updates and deletes a job', async () => {
    const { agent } = await loggedInAgent(app);

    const created = await agent.post('/api/jobs').send(jobInput).expect(201);
    const job = created.body as JobDto;
    expect(job).toMatchObject({ ...jobInput, status: 'open' });
    expect(job.applicationCounts).toEqual({ total: 0, pending: 0, scored: 0, failed: 0 });

    const list = (await agent.get('/api/jobs').expect(200)).body as Paginated<JobDto>;
    expect(list.total).toBe(1);
    expect(list.items[0]?.id).toBe(job.id);

    await agent.get(`/api/jobs/${job.id}`).expect(200);

    const updated = await agent.patch(`/api/jobs/${job.id}`).send({ status: 'closed' }).expect(200);
    expect((updated.body as JobDto).status).toBe('closed');

    await agent.delete(`/api/jobs/${job.id}`).expect(204);
    await agent.get(`/api/jobs/${job.id}`).expect(404);
  });

  it("returns 404 for another recruiter's job", async () => {
    const owner = await loggedInAgent(app, 'Owner');
    const other = await loggedInAgent(app, 'Other');
    const job = (await owner.agent.post('/api/jobs').send(jobInput).expect(201)).body as JobDto;

    await other.agent.get(`/api/jobs/${job.id}`).expect(404);
    await other.agent.patch(`/api/jobs/${job.id}`).send({ title: 'Hijacked' }).expect(404);
    await other.agent.delete(`/api/jobs/${job.id}`).expect(404);
    const list = (await other.agent.get('/api/jobs').expect(200)).body as Paginated<JobDto>;
    expect(list.total).toBe(0);
  });

  it('PATCH only changes the fields sent (does not reopen a closed job)', async () => {
    const { agent } = await loggedInAgent(app);
    const job = (
      await agent
        .post('/api/jobs')
        .send({ ...jobInput, status: 'closed' })
        .expect(201)
    ).body as JobDto;

    const res = await agent.patch(`/api/jobs/${job.id}`).send({ title: 'Renamed' }).expect(200);
    expect(res.body as JobDto).toMatchObject({ title: 'Renamed', status: 'closed' });
    await agent.patch(`/api/jobs/${job.id}`).send({}).expect(400);
  });

  it('validates input', async () => {
    const { agent } = await loggedInAgent(app);
    await agent.post('/api/jobs').send({ title: '' }).expect(400);
    await agent
      .post('/api/jobs')
      .send({ ...jobInput, status: 'archived' })
      .expect(400);
    await agent.patch('/api/jobs/not-a-uuid').send({ title: 'x' }).expect(400);
  });

  it('clears the cached embedding only when the job text changes', async () => {
    const { agent } = await loggedInAgent(app);
    const job = (await agent.post('/api/jobs').send(jobInput).expect(201)).body as JobDto;
    const setEmbedding = () =>
      db
        .update(jobs)
        .set({ embedding: [0.1, 0.2], embeddingUpdatedAt: new Date() })
        .where(eq(jobs.id, job.id));
    const getEmbedding = async () =>
      (await db.select({ e: jobs.embedding }).from(jobs).where(eq(jobs.id, job.id)))[0]?.e;

    await setEmbedding();
    await agent.patch(`/api/jobs/${job.id}`).send({ status: 'closed' }).expect(200);
    expect(await getEmbedding()).toEqual([0.1, 0.2]);

    await agent
      .patch(`/api/jobs/${job.id}`)
      .send({ requirements: jobInput.requirements })
      .expect(200);
    expect(await getEmbedding()).toEqual([0.1, 0.2]);

    await agent.patch(`/api/jobs/${job.id}`).send({ requirements: 'Go and Rust' }).expect(200);
    expect(await getEmbedding()).toBeNull();
  });

  it('deletes stored resumes when a job is deleted', async () => {
    const { agent } = await loggedInAgent(app);
    const job = (await agent.post('/api/jobs').send(jobInput).expect(201)).body as JobDto;
    const key = `resumes/${job.id}/a.pdf`;
    await storage.save(key, Buffer.from('%PDF-1.4'));
    await db.insert(applications).values({
      jobId: job.id,
      candidateName: 'C',
      candidateEmail: 'c@example.com',
      resumePath: key,
      resumeOriginalName: 'a.pdf',
    });

    await agent.delete(`/api/jobs/${job.id}`).expect(204);
    expect(storage.files.has(key)).toBe(false);
    expect(await db.select().from(applications)).toHaveLength(0);
  });
});

describe('public jobs', () => {
  it('lists only open jobs and hides recruiter-only fields', async () => {
    const { agent } = await loggedInAgent(app);
    const open = (await agent.post('/api/jobs').send(jobInput).expect(201)).body as JobDto;
    await agent
      .post('/api/jobs')
      .send({ ...jobInput, title: 'Closed role', status: 'closed' })
      .expect(201);

    const res = await request(app).get('/api/public/jobs').expect(200);
    const body = res.body as Paginated<PublicJobDto & Record<string, unknown>>;
    expect(body.total).toBe(1);
    expect(body.items[0]?.id).toBe(open.id);
    expect(body.items[0]).not.toHaveProperty('recruiterId');
    expect(body.items[0]).not.toHaveProperty('embedding');
    expect(body.items[0]).not.toHaveProperty('applicationCounts');
  });

  it('shows a closed job by id (with status) and 404s unknown or malformed ids', async () => {
    const { agent } = await loggedInAgent(app);
    const closed = (
      await agent
        .post('/api/jobs')
        .send({ ...jobInput, status: 'closed' })
        .expect(201)
    ).body as JobDto;

    const res = await request(app).get(`/api/public/jobs/${closed.id}`).expect(200);
    expect((res.body as PublicJobDto).status).toBe('closed');

    await request(app).get(`/api/public/jobs/${crypto.randomUUID()}`).expect(404);
    await request(app).get('/api/public/jobs/not-a-uuid').expect(404);
  });
});
