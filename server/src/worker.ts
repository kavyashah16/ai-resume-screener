import { Worker } from 'bullmq';
import { createAiProviders } from './ai/providers.js';
import { loadEnv } from './config/env.js';
import { createDb } from './db/client.js';
import { createPool } from './db/pool.js';
import { createLogger } from './lib/logger.js';
import { createRedis } from './lib/redis.js';
import { registerGracefulShutdown } from './lib/shutdown.js';
import { RESUME_QUEUE_NAME } from './queue/constants.js';
import type { ResumeJobData } from './queue/resume-queue.js';
import { createApplicationsRepo } from './repositories/applications-repo.js';
import { createJobsRepo } from './repositories/jobs-repo.js';
import { LocalDiskStorage } from './storage/local-disk-storage.js';
import { createApplicationProcessor } from './worker/process-application.js';
import { runResumeJob } from './worker/run-job.js';

const env = loadEnv();
const logger = createLogger({
  level: env.LOG_LEVEL,
  pretty: (env.LOG_FORMAT ?? (env.NODE_ENV === 'development' ? 'pretty' : 'json')) === 'pretty',
  name: 'worker',
});

let ai: ReturnType<typeof createAiProviders>;
try {
  ai = createAiProviders(env);
} catch (err) {
  logger.fatal({ err }, 'invalid AI configuration');
  process.exit(1);
}
if (env.AI_PROVIDER === 'fake') {
  logger.warn('AI_PROVIDER=fake: using deterministic offline providers, NOT real AI scoring');
}

const pool = createPool(env.DATABASE_URL);
const db = createDb(pool);
const applications = createApplicationsRepo(db);
const processApplication = createApplicationProcessor({
  applications,
  jobs: createJobsRepo(db),
  storage: new LocalDiskStorage(env.UPLOAD_DIR),
  embeddings: ai.embeddings,
  llm: ai.llm,
  logger,
});

// BullMQ workers need maxRetriesPerRequest: null (they use blocking commands).
const connection = createRedis(env.REDIS_URL, { maxRetriesPerRequest: null });

const worker = new Worker<ResumeJobData>(
  RESUME_QUEUE_NAME,
  (job) => runResumeJob(job, { process: processApplication, applications, logger }),
  {
    connection,
    concurrency: env.WORKER_CONCURRENCY,
    // LLM calls can take a while; BullMQ renews the lock while the job runs.
    lockDuration: 60_000,
  },
);

worker.on('ready', () => {
  logger.info(
    {
      queue: RESUME_QUEUE_NAME,
      concurrency: env.WORKER_CONCURRENCY,
      embeddings: ai.embeddings.id,
      llm: ai.llm.id,
    },
    'worker ready',
  );
});
worker.on('failed', (job, err) => {
  logger.warn({ applicationId: job?.data.applicationId, err: err.message }, 'job attempt failed');
});
worker.on('error', (err) => logger.error({ err }, 'worker error'));

registerGracefulShutdown(logger, [
  // Stops taking new jobs and waits for in-flight jobs to finish.
  { name: 'worker', close: () => worker.close() },
  { name: 'postgres', close: () => pool.end() },
  { name: 'redis', close: () => connection.quit() },
]);
