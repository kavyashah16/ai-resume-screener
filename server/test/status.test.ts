import type { CandidateStatusResponse, JobDto } from '@screener/shared';
import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApplicationsRepo } from '../src/repositories/applications-repo.js';
import { createJobsRepo } from '../src/repositories/jobs-repo.js';
import { toCandidateStatus } from '../src/services/status-service.js';
import { createApplicationProcessor } from '../src/worker/process-application.js';
import { FakeQueue } from './helpers/fake-queue.js';
import { makePdf, SAMPLE_RESUME_LINES } from './helpers/fixtures.js';
import { MemoryStorage } from './helpers/memory-storage.js';
import { StubEmbeddings, StubLlm, STUB_ANALYSIS } from './helpers/stub-ai.js';
import { buildTestApp, loggedInAgent, testLogger, useTestDb } from './helpers/test-app.js';

const { db } = useTestDb();
let storage: MemoryStorage;
let app: ReturnType<typeof buildTestApp>;

beforeEach(() => {
  storage = new MemoryStorage();
  app = buildTestApp(db, { storage, resumeQueue: new FakeQueue() });
});

const EMAIL = 'candidate@example.com';

async function setupApplication() {
  const recruiter = await loggedInAgent(app);
  const job = (
    await recruiter.agent
      .post('/api/jobs')
      .send({ title: 'Data Engineer', description: 'Pipelines.', requirements: 'SQL, Python' })
      .expect(201)
  ).body as JobDto;
  const res = await request(app)
    .post(`/api/public/jobs/${job.id}/apply`)
    .field('name', 'Casey Candidate')
    .field('email', EMAIL)
    .attach('resume', makePdf(SAMPLE_RESUME_LINES), {
      filename: 'cv.pdf',
      contentType: 'application/pdf',
    })
    .expect(201);
  return { recruiter, job, applicationId: (res.body as { applicationId: string }).applicationId };
}

const lookup = (body: object) => request(app).post('/api/public/applications/status').send(body);

describe('POST /api/public/applications/status', () => {
  it('returns only candidate-safe fields for a just-submitted application', async () => {
    const { applicationId } = await setupApplication();
    const res = await lookup({ applicationId, email: EMAIL }).expect(200);

    expect(Object.keys(res.body as object).sort()).toEqual(
      ['applicationId', 'jobTitle', 'processingState', 'status', 'submittedAt'].sort(),
    );
    expect(res.body).toMatchObject({
      applicationId,
      jobTitle: 'Data Engineer',
      processingState: 'received',
      status: 'received',
    } satisfies Partial<CandidateStatusResponse>);
  });

  it('never exposes scores or AI output, even after scoring', async () => {
    const { applicationId } = await setupApplication();
    await createApplicationProcessor({
      applications: createApplicationsRepo(db),
      jobs: createJobsRepo(db),
      storage,
      embeddings: new StubEmbeddings(),
      llm: new StubLlm(),
      logger: testLogger,
    })(applicationId);

    const res = await lookup({ applicationId, email: EMAIL }).expect(200);
    const raw = JSON.stringify(res.body);

    expect(res.body).toMatchObject({ processingState: 'processed', status: 'under_review' });
    for (const forbidden of [
      'score',
      'Score',
      'recommendation',
      'Recommendation',
      'reason',
      'strengths',
      'weaknesses',
      'interview_questions',
      'interviewQuestions',
      'reviewNote',
      'resume',
      'email',
    ]) {
      expect(raw).not.toContain(forbidden);
    }
    expect(raw).not.toContain(STUB_ANALYSIS.decision_reason);
    expect(raw).not.toContain(STUB_ANALYSIS.strengths[0]!);
  });

  it('reflects the recruiter decision in candidate-friendly terms', async () => {
    const { recruiter, applicationId } = await setupApplication();
    const cases = [
      ['shortlisted', 'shortlisted'],
      ['interview', 'interview'],
      ['hired', 'interview'],
      ['rejected', 'not_selected'],
    ] as const;
    for (const [reviewStatus, expected] of cases) {
      await recruiter.agent
        .patch(`/api/applications/${applicationId}/review`)
        .send({ reviewStatus, reviewNote: 'private note' })
        .expect(200);
      const res = await lookup({ applicationId, email: EMAIL }).expect(200);
      expect((res.body as CandidateStatusResponse).status).toBe(expected);
      expect(JSON.stringify(res.body)).not.toContain('private note');
    }
  });

  it('matches the email case-insensitively', async () => {
    const { applicationId } = await setupApplication();
    await lookup({ applicationId, email: '  CANDIDATE@example.com ' }).expect(200);
  });

  it('returns the same generic 404 for a wrong id, a wrong email and malformed input', async () => {
    const { applicationId } = await setupApplication();
    const responses = await Promise.all([
      lookup({ applicationId, email: 'someone-else@example.com' }),
      lookup({ applicationId: crypto.randomUUID(), email: EMAIL }),
      lookup({ applicationId: 'not-a-uuid', email: EMAIL }),
      lookup({ applicationId, email: 'not-an-email' }),
      lookup({}),
    ]);
    for (const res of responses) {
      expect(res.status).toBe(404);
      expect(res.body).toEqual(responses[0].body);
    }
  });

  it('is not available via GET (email must not go in URLs)', async () => {
    await request(app).get(`/api/public/applications/status?email=${EMAIL}`).expect(404);
  });
});

describe('toCandidateStatus', () => {
  it('maps processing + review states', () => {
    expect(toCandidateStatus('new', 'queued')).toBe('received');
    expect(toCandidateStatus('new', 'failed')).toBe('received');
    expect(toCandidateStatus('new', 'scored')).toBe('under_review');
    expect(toCandidateStatus('rejected', 'scored')).toBe('not_selected');
  });
});
