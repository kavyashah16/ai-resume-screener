import { Queue, type ConnectionOptions, type JobsOptions } from 'bullmq';
import { RESUME_QUEUE_NAME } from './constants.js';

export interface ResumeJobData {
  applicationId: string;
}

export type RequeueResult = 'queued' | 'already_queued';

/** Producer side of the resume-processing queue. */
export interface ResumeQueue {
  /** Idempotent: the BullMQ job id is the application id. */
  enqueue(applicationId: string): Promise<void>;
  /** Re-enqueue a failed application. No-op if it is already waiting or running. */
  requeue(applicationId: string): Promise<RequeueResult>;
  close(): Promise<void>;
}

export const RESUME_JOB_NAME = 'process-resume';

export const resumeJobOptions = {
  attempts: 3,
  backoff: { type: 'exponential', delay: 10_000 },
  removeOnComplete: { age: 24 * 3600, count: 1000 },
  removeOnFail: { age: 7 * 24 * 3600 },
} satisfies JobsOptions;

const IN_FLIGHT_STATES = new Set([
  'active',
  'waiting',
  'delayed',
  'prioritized',
  'waiting-children',
]);

export class BullResumeQueue implements ResumeQueue {
  private readonly queue: Queue<ResumeJobData>;

  constructor(connection: ConnectionOptions) {
    this.queue = new Queue<ResumeJobData>(RESUME_QUEUE_NAME, {
      connection,
      defaultJobOptions: resumeJobOptions,
    });
  }

  waitUntilReady(): Promise<unknown> {
    return this.queue.waitUntilReady();
  }

  async enqueue(applicationId: string): Promise<void> {
    await this.queue.add(RESUME_JOB_NAME, { applicationId }, { jobId: applicationId });
  }

  async requeue(applicationId: string): Promise<RequeueResult> {
    const existing = await this.queue.getJob(applicationId);
    if (existing) {
      const state = await existing.getState();
      if (IN_FLIGHT_STATES.has(state)) return 'already_queued';
      // Completed/failed jobs keep their id reserved until removed.
      await existing.remove();
    }
    await this.enqueue(applicationId);
    return 'queued';
  }

  async close(): Promise<void> {
    await this.queue.close();
  }
}
