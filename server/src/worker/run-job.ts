import { UnrecoverableError } from 'bullmq';
import { pipelineConfig } from '../config/pipeline.js';
import type { Logger } from '../lib/logger.js';
import type { ResumeJobData } from '../queue/resume-queue.js';
import type { ApplicationsRepo } from '../repositories/applications-repo.js';
import {
  isPermanentError,
  type ApplicationProcessor,
  type ProcessOutcome,
} from './process-application.js';

/** The subset of a BullMQ Job this handler needs (keeps it unit-testable). */
export interface JobLike {
  id?: string | undefined;
  data: ResumeJobData;
  attemptsMade: number;
  opts: { attempts?: number | undefined };
}

/** Short, recruiter-readable error text. Never includes stack traces. */
export function shortError(err: unknown): string {
  const message = err instanceof Error ? err.message : String(err);
  const clean = message.replace(/\s+/g, ' ').trim() || 'Unknown error';
  return clean.length > pipelineConfig.maxErrorLength
    ? `${clean.slice(0, pipelineConfig.maxErrorLength - 1)}…`
    : clean;
}

/**
 * Runs one attempt. On the final attempt (or a permanent error) marks the application
 * failed with a short message. Permanent errors become UnrecoverableError so BullMQ stops
 * retrying; transient errors are rethrown for BullMQ's exponential backoff.
 */
export async function runResumeJob(
  job: JobLike,
  deps: { process: ApplicationProcessor; applications: ApplicationsRepo; logger: Logger },
): Promise<ProcessOutcome> {
  const { applicationId } = job.data;
  const attempt = job.attemptsMade + 1;
  const maxAttempts = job.opts.attempts ?? 1;
  const log = deps.logger.child({ applicationId, attempt, maxAttempts });

  try {
    return await deps.process(applicationId);
  } catch (err) {
    const permanent = isPermanentError(err);
    const finalAttempt = permanent || attempt >= maxAttempts;
    const message = shortError(err);

    if (finalAttempt) {
      log.error({ err, permanent }, 'processing failed permanently');
      await deps.applications.markFailed(applicationId, message);
    } else {
      log.warn({ err }, 'processing failed, will retry');
    }

    if (permanent) throw new UnrecoverableError(message);
    throw err;
  }
}
