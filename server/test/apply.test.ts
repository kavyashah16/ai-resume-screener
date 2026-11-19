import { errorResponseSchema, RESUME_TYPES, type JobDto } from '@screener/shared';
import { eq } from 'drizzle-orm';
import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { applications } from '../src/db/schema.js';
import { FakeQueue } from './helpers/fake-queue.js';
import { makeDocx, makePdf, SAMPLE_RESUME_LINES } from './helpers/fixtures.js';
import { MemoryStorage } from './helpers/memory-storage.js';
import { buildTestApp, loggedInAgent, useTestDb } from './helpers/test-app.js';

const { db } = useTestDb();
let storage: MemoryStorage;
let queue: FakeQueue;
let app: ReturnType<typeof buildTestApp>;

const jobInput = {
  title: 'Backend Engineer',
  description: 'APIs in TypeScript.',
  requirements: 'Node.js, PostgreSQL',
};

async function createJob(overrides: Record<string, unknown> = {}): Promise<JobDto> {
  const { agent } = await loggedInAgent(app);
  return (
    await agent
      .post('/api/jobs')
      .send({ ...jobInput, ...overrides })
      .expect(201)
  ).body as JobDto;
}

function apply(
  jobId: string,
  opts: {
    name?: string;
    email?: string;
    file?: Buffer;
    filename?: string;
    contentType?: string;
  } = {},
) {
  const req = request(app)
    .post(`/api/public/jobs/${jobId}/apply`)
    .field('name', opts.name ?? 'Jordan Example')
    .field('email', opts.email ?? 'jordan@example.com');
  if (opts.file === undefined) {
    return req.attach('resume', makePdf(SAMPLE_RESUME_LINES), {
      filename: opts.filename ?? 'resume.pdf',
      contentType: opts.contentType ?? RESUME_TYPES.pdf.mime,
    });
  }
  return req.attach('resume', opts.file, {
    filename: opts.filename ?? 'resume.pdf',
    contentType: opts.contentType ?? RESUME_TYPES.pdf.mime,
  });
}

beforeEach(() => {
  storage = new MemoryStorage();
  queue = new FakeQueue();
  app = buildTestApp(db, { storage, resumeQueue: queue });
});

describe('POST /api/public/jobs/:id/apply', () => {
  it('stores the resume, inserts a queued application, enqueues it and returns the id', async () => {
    const job = await createJob();
    const res = await apply(job.id, { email: '  Jordan@Example.COM ' }).expect(201);
    const { applicationId } = res.body as { applicationId: string };

    expect(applicationId).toMatch(/^[0-9a-f-]{36}$/);
    expect(queue.enqueued).toEqual([applicationId]);

    const [row] = await db.select().from(applications).where(eq(applications.id, applicationId));
    expect(row).toMatchObject({
      jobId: job.id,
      candidateName: 'Jordan Example',
      candidateEmail: 'jordan@example.com',
      processingStatus: 'queued',
      reviewStatus: 'new',
      resumeOriginalName: 'resume.pdf',
      resumePath: `resumes/${job.id}/${applicationId}.pdf`,
      finalScore: null,
    });
    expect(storage.files.get(row!.resumePath)?.subarray(0, 5).toString()).toBe('%PDF-');
  });

  it('accepts DOCX, including a generic octet-stream MIME type', async () => {
    const job = await createJob();
    await apply(job.id, {
      file: makeDocx(SAMPLE_RESUME_LINES),
      filename: 'cv.docx',
      contentType: 'application/octet-stream',
    }).expect(201);
  });

  it('rejects a duplicate application to the same job with 409', async () => {
    const job = await createJob();
    await apply(job.id).expect(201);
    const res = await apply(job.id, { email: 'JORDAN@example.com' }).expect(409);
    expect(errorResponseSchema.parse(res.body).error.code).toBe('DUPLICATE_APPLICATION');
    expect(queue.enqueued).toHaveLength(1);
    expect(storage.files.size).toBe(1);
  });

  it('allows the same email on a different job', async () => {
    const a = await createJob();
    const b = await createJob({ title: 'Other' });
    await apply(a.id).expect(201);
    await apply(b.id).expect(201);
  });

  it('rejects files whose bytes are not PDF/DOCX, even if named .pdf', async () => {
    const job = await createJob();
    const res = await apply(job.id, { file: Buffer.from('MZ\x90\x00 not a pdf') }).expect(415);
    expect(errorResponseSchema.parse(res.body).error.code).toBe('UNSUPPORTED_MEDIA_TYPE');
    expect(storage.files.size).toBe(0);
  });

  it('rejects a mismatched extension or declared MIME type', async () => {
    const job = await createJob();
    await apply(job.id, { filename: 'resume.docx' }).expect(415);
    await apply(job.id, { contentType: 'image/png' }).expect(415);
  });

  it('rejects a plain ZIP pretending to be a DOCX', async () => {
    const job = await createJob();
    const zipOnly = Buffer.concat([Buffer.from([0x50, 0x4b, 0x03, 0x04]), Buffer.alloc(100)]);
    await apply(job.id, {
      file: zipOnly,
      filename: 'cv.docx',
      contentType: RESUME_TYPES.docx.mime,
    }).expect(415);
  });

  it('rejects files over 5 MB with 413', async () => {
    const job = await createJob();
    const big = Buffer.concat([Buffer.from('%PDF-1.4\n'), Buffer.alloc(5 * 1024 * 1024)]);
    const res = await apply(job.id, { file: big }).expect(413);
    expect(errorResponseSchema.parse(res.body).error.code).toBe('PAYLOAD_TOO_LARGE');
  });

  it('requires a file and valid fields', async () => {
    const job = await createJob();
    await request(app)
      .post(`/api/public/jobs/${job.id}/apply`)
      .field('name', 'A')
      .field('email', 'a@example.com')
      .expect(400);
    await apply(job.id, { email: 'not-an-email' }).expect(400);
    await apply(job.id, { name: '   ' }).expect(400);
  });

  it('returns 404 for unknown jobs and 409 JOB_CLOSED for closed jobs', async () => {
    await apply(crypto.randomUUID()).expect(404);
    await apply('not-a-uuid').expect(404);

    const closed = await createJob({ status: 'closed' });
    const res = await apply(closed.id).expect(409);
    expect(errorResponseSchema.parse(res.body).error.code).toBe('JOB_CLOSED');
  });

  it('rolls back and returns 503 when the queue is unavailable', async () => {
    const job = await createJob();
    queue.failNext = true;
    const res = await apply(job.id).expect(503);
    expect(errorResponseSchema.parse(res.body).error.code).toBe('SERVICE_UNAVAILABLE');
    expect(await db.select().from(applications)).toHaveLength(0);
    expect(storage.files.size).toBe(0);

    // The candidate can simply try again.
    await apply(job.id).expect(201);
  });
});
