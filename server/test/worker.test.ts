import type { ApplicationDetailDto, ApplicationListResponse, JobDto } from '@screener/shared';
import { UnrecoverableError } from 'bullmq';
import request from 'supertest';
import { eq } from 'drizzle-orm';
import { beforeEach, describe, expect, it } from 'vitest';
import { PermanentAiError } from '../src/ai/types.js';
import { createApplicationsRepo } from '../src/repositories/applications-repo.js';
import { applications, jobs } from '../src/db/schema.js';
import { createJobsRepo } from '../src/repositories/jobs-repo.js';
import { createApplicationProcessor } from '../src/worker/process-application.js';
import { runResumeJob } from '../src/worker/run-job.js';
import { FakeQueue } from './helpers/fake-queue.js';
import { makePdf, SAMPLE_RESUME_LINES } from './helpers/fixtures.js';
import { MemoryStorage } from './helpers/memory-storage.js';
import { StubEmbeddings, StubLlm, STUB_ANALYSIS } from './helpers/stub-ai.js';
import { buildTestApp, loggedInAgent, testLogger, useTestDb } from './helpers/test-app.js';

const { db } = useTestDb();
const applicationsRepo = createApplicationsRepo(db);
const jobsRepo = createJobsRepo(db);

let storage: MemoryStorage;
let queue: FakeQueue;
let embeddings: StubEmbeddings;
let llm: StubLlm;
let app: ReturnType<typeof buildTestApp>;
let processApplication: ReturnType<typeof createApplicationProcessor>;

beforeEach(() => {
  storage = new MemoryStorage();
  queue = new FakeQueue();
  embeddings = new StubEmbeddings();
  llm = new StubLlm();
  app = buildTestApp(db, { storage, resumeQueue: queue });
  processApplication = createApplicationProcessor({
    applications: applicationsRepo,
    jobs: jobsRepo,
    storage,
    embeddings,
    llm,
    logger: testLogger,
  });
});

const jobInput = {
  title: 'Backend Engineer',
  description: 'APIs in TypeScript.',
  requirements: 'Node.js, PostgreSQL, Kubernetes',
};

async function setup() {
  const recruiter = await loggedInAgent(app);
  const job = (await recruiter.agent.post('/api/jobs').send(jobInput).expect(201)).body as JobDto;
  return { recruiter, job };
}

async function applyTo(jobId: string, email: string, file = makePdf(SAMPLE_RESUME_LINES)) {
  const res = await request(app)
    .post(`/api/public/jobs/${jobId}/apply`)
    .field('name', `Candidate ${email}`)
    .field('email', email)
    .attach('resume', file, { filename: 'cv.pdf', contentType: 'application/pdf' })
    .expect(201);
  return (res.body as { applicationId: string }).applicationId;
}

async function row(id: string) {
  const [r] = await db.select().from(applications).where(eq(applications.id, id));
  return r!;
}

function jobLike(applicationId: string, attemptsMade = 0) {
  return { data: { applicationId }, attemptsMade, opts: { attempts: 3 } };
}

describe('worker pipeline', () => {
  it('scores an application end to end and stores every AI field', async () => {
    const { job } = await setup();
    const id = await applyTo(job.id, 'a@example.com');
    expect((await row(id)).processingStatus).toBe('queued');

    await expect(processApplication(id)).resolves.toBe('scored');

    const r = await row(id);
    // cosine 0.7 with the default band (0.5..0.9) -> 50; final = 0.4*50 + 0.6*80 = 68
    expect(r).toMatchObject({
      processingStatus: 'scored',
      processingError: null,
      similarityScore: 50,
      llmScore: 80,
      finalScore: 68,
      aiRecommendation: 'shortlist',
      aiDecisionReason: STUB_ANALYSIS.decision_reason,
      strengths: STUB_ANALYSIS.strengths,
      weaknesses: STUB_ANALYSIS.weaknesses,
      interviewQuestions: STUB_ANALYSIS.interview_questions,
      // The AI never touches the recruiter decision.
      reviewStatus: 'new',
    });
    expect(r.resumeText).toContain('Kubernetes in production');
    expect(r.resumeEmbedding).toHaveLength(4);

    // The LLM saw the resume and job inside delimiters, with the injection rule.
    expect(llm.requests[0]?.prompt).toContain('<resume>');
    expect(llm.requests[0]?.system).toMatch(/untrusted/i);
  });

  it('caches the job embedding and reuses it for later applications', async () => {
    const { job } = await setup();
    const a = await applyTo(job.id, 'a@example.com');
    const b = await applyTo(job.id, 'b@example.com');

    await processApplication(a);
    await processApplication(b);
    expect(embeddings.calls).toEqual(['job', 'resume', 'resume']);

    const [j] = await db.select().from(jobs).where(eq(jobs.id, job.id));
    expect(j?.embedding).toEqual([1, 0, 0, 0]);
    expect(j?.embeddingUpdatedAt).toBeInstanceOf(Date);
  });

  it('recomputes the job embedding after the requirements change', async () => {
    const { recruiter, job } = await setup();
    await processApplication(await applyTo(job.id, 'a@example.com'));
    await recruiter.agent
      .patch(`/api/jobs/${job.id}`)
      .send({ requirements: 'Go, Rust' })
      .expect(200);
    await processApplication(await applyTo(job.id, 'b@example.com'));
    expect(embeddings.calls).toEqual(['job', 'resume', 'job', 'resume']);
  });

  it('is idempotent: re-running a scored application is a no-op', async () => {
    const { job } = await setup();
    const id = await applyTo(job.id, 'a@example.com');
    await processApplication(id);
    await expect(processApplication(id)).resolves.toBe('skipped');
    expect(llm.requests).toHaveLength(1);
  });

  it('skips applications deleted after being queued', async () => {
    await expect(processApplication(crypto.randomUUID())).resolves.toBe('skipped');
  });

  it('retries once on invalid LLM output, then fails permanently', async () => {
    const { job } = await setup();
    const id = await applyTo(job.id, 'a@example.com');
    llm.responses = ['{"llm_score": 500}', 'still not valid'];

    await expect(
      runResumeJob(jobLike(id), {
        process: processApplication,
        applications: applicationsRepo,
        logger: testLogger,
      }),
    ).rejects.toBeInstanceOf(UnrecoverableError);

    expect(llm.requests).toHaveLength(2);
    const r = await row(id);
    expect(r.processingStatus).toBe('failed');
    expect(r.processingError).toMatch(/invalid output twice/);
    // Text extraction succeeded, so it is kept for the recruiter.
    expect(r.resumeText).toContain('Jordan Example');
  });

  it('fails clearly and permanently on a scanned (text-less) PDF', async () => {
    const { job } = await setup();
    const id = await applyTo(job.id, 'a@example.com', makePdf([]));

    await expect(
      runResumeJob(jobLike(id), {
        process: processApplication,
        applications: applicationsRepo,
        logger: testLogger,
      }),
    ).rejects.toBeInstanceOf(UnrecoverableError);

    const r = await row(id);
    expect(r.processingStatus).toBe('failed');
    expect(r.processingError).toMatch(/scanned/);
    expect(embeddings.calls).toHaveLength(0);
  });

  it('leaves transient errors to BullMQ until the final attempt', async () => {
    const { job } = await setup();
    const id = await applyTo(job.id, 'a@example.com');
    const rateLimited = new Error('429 RESOURCE_EXHAUSTED');
    embeddings.failWith = rateLimited;
    const deps = {
      process: processApplication,
      applications: applicationsRepo,
      logger: testLogger,
    };

    // Attempts 1 and 2: rethrown as-is (BullMQ backs off and retries); not marked failed.
    await expect(runResumeJob(jobLike(id, 0), deps)).rejects.toBe(rateLimited);
    await expect(runResumeJob(jobLike(id, 1), deps)).rejects.toBe(rateLimited);
    expect((await row(id)).processingStatus).toBe('processing');

    // Attempt 3 of 3: marked failed with a short message.
    await expect(runResumeJob(jobLike(id, 2), deps)).rejects.toBe(rateLimited);
    const r = await row(id);
    expect(r.processingStatus).toBe('failed');
    expect(r.processingError).toBe('429 RESOURCE_EXHAUSTED');
  });

  it('treats permanent AI errors (bad key / unknown model) as unrecoverable', async () => {
    const { job } = await setup();
    const id = await applyTo(job.id, 'a@example.com');
    llm.failWith = new PermanentAiError('Gemini analysis failed (404): model not found');
    await expect(
      runResumeJob(jobLike(id), {
        process: processApplication,
        applications: applicationsRepo,
        logger: testLogger,
      }),
    ).rejects.toBeInstanceOf(UnrecoverableError);
    expect((await row(id)).processingError).toMatch(/model not found/);
  });

  it('fails permanently when the stored file is missing', async () => {
    const { job } = await setup();
    const id = await applyTo(job.id, 'a@example.com');
    storage.files.clear();
    await expect(
      runResumeJob(jobLike(id), {
        process: processApplication,
        applications: applicationsRepo,
        logger: testLogger,
      }),
    ).rejects.toBeInstanceOf(UnrecoverableError);
    expect((await row(id)).processingError).toMatch(/missing/);
  });
});

describe('recruiter applications API', () => {
  it('ranks applications by final score, unscored last, with filters and pagination', async () => {
    const { recruiter, job } = await setup();
    const low = await applyTo(job.id, 'low@example.com');
    const high = await applyTo(job.id, 'high@example.com');
    const pending = await applyTo(job.id, 'pending@example.com');

    llm.responses = [
      JSON.stringify({ ...STUB_ANALYSIS, llm_score: 20, recommendation: 'reject' }),
      JSON.stringify({ ...STUB_ANALYSIS, llm_score: 95 }),
    ];
    await processApplication(low);
    await processApplication(high);

    const res = await recruiter.agent.get(`/api/jobs/${job.id}/applications`).expect(200);
    const body = res.body as ApplicationListResponse;
    expect(body.items.map((i) => i.id)).toEqual([high, low, pending]);
    expect(body.items[0]).toMatchObject({ finalScore: 77, aiRecommendation: 'shortlist' });
    expect(body.pendingCount).toBe(1);
    expect(body.total).toBe(3);

    const rejects = (
      await recruiter.agent
        .get(`/api/jobs/${job.id}/applications?aiRecommendation=reject`)
        .expect(200)
    ).body as ApplicationListResponse;
    expect(rejects.items.map((i) => i.id)).toEqual([low]);

    const page2 = (
      await recruiter.agent.get(`/api/jobs/${job.id}/applications?page=2&pageSize=2`).expect(200)
    ).body as ApplicationListResponse;
    expect(page2.items.map((i) => i.id)).toEqual([pending]);

    await recruiter.agent.get(`/api/jobs/${job.id}/applications?reviewStatus=bogus`).expect(400);
  });

  it('returns detail, updates review status independently of the AI, and serves the resume', async () => {
    const { recruiter, job } = await setup();
    const id = await applyTo(job.id, 'a@example.com');
    await processApplication(id);

    const detail = (await recruiter.agent.get(`/api/applications/${id}`).expect(200))
      .body as ApplicationDetailDto & Record<string, unknown>;
    expect(detail).toMatchObject({
      job: { id: job.id, title: jobInput.title },
      aiDecisionReason: STUB_ANALYSIS.decision_reason,
      resumeUrl: `/api/applications/${id}/resume`,
      reviewStatus: 'new',
    });
    expect(detail).not.toHaveProperty('resumeEmbedding');
    expect(detail).not.toHaveProperty('resumePath');

    // AI says shortlist; the recruiter rejects. Their decision stands.
    const reviewed = (
      await recruiter.agent
        .patch(`/api/applications/${id}/review`)
        .send({ reviewStatus: 'rejected', reviewNote: 'Need Kubernetes' })
        .expect(200)
    ).body as ApplicationDetailDto;
    expect(reviewed).toMatchObject({
      reviewStatus: 'rejected',
      reviewNote: 'Need Kubernetes',
      aiRecommendation: 'shortlist',
    });
    expect(reviewed.reviewedAt).not.toBeNull();
    await recruiter.agent
      .patch(`/api/applications/${id}/review`)
      .send({ reviewStatus: 'maybe' })
      .expect(400);

    const file = await recruiter.agent.get(`/api/applications/${id}/resume`).expect(200);
    expect(file.headers['content-type']).toBe('application/pdf');
    expect(file.headers['content-disposition']).toMatch(/^attachment; filename="?cv\.pdf"?$/);
  });

  it('retries a failed application (and only a failed one)', async () => {
    const { recruiter, job } = await setup();
    const id = await applyTo(job.id, 'a@example.com', makePdf([]));
    await runResumeJob(jobLike(id), {
      process: processApplication,
      applications: applicationsRepo,
      logger: testLogger,
    }).catch(() => undefined);
    expect((await row(id)).processingStatus).toBe('failed');

    queue.enqueued.length = 0;
    const res = await recruiter.agent.post(`/api/applications/${id}/retry`).expect(202);
    expect((res.body as ApplicationDetailDto).processingStatus).toBe('queued');
    expect((res.body as ApplicationDetailDto).processingError).toBeNull();
    expect(queue.enqueued).toEqual([id]);

    // Now queued, so another retry is a conflict.
    await recruiter.agent.post(`/api/applications/${id}/retry`).expect(409);
  });

  it("scopes everything to the recruiter's own jobs", async () => {
    const { job } = await setup();
    const id = await applyTo(job.id, 'a@example.com');
    const other = await loggedInAgent(app, 'Other');

    await other.agent.get(`/api/jobs/${job.id}/applications`).expect(404);
    await other.agent.get(`/api/applications/${id}`).expect(404);
    await other.agent
      .patch(`/api/applications/${id}/review`)
      .send({ reviewStatus: 'hired' })
      .expect(404);
    await other.agent.post(`/api/applications/${id}/retry`).expect(404);
    await other.agent.get(`/api/applications/${id}/resume`).expect(404);
  });
});
