import { RESUME_TYPES } from '@screener/shared';
import { isUniqueViolation } from '../db/client.js';
import {
  BadRequestError,
  ConflictError,
  NotFoundError,
  ServiceUnavailableError,
  UnsupportedMediaTypeError,
} from '../lib/errors.js';
import { sanitizeFilename, validateResume } from '../lib/file-type.js';
import type { Logger } from '../lib/logger.js';
import type { ResumeQueue } from '../queue/resume-queue.js';
import type { ApplicationsRepo } from '../repositories/applications-repo.js';
import type { JobsRepo } from '../repositories/jobs-repo.js';
import type { StorageService } from '../storage/storage-service.js';

export interface UploadedResume {
  buffer: Buffer;
  originalname: string;
  mimetype: string;
}

const DUPLICATE_MESSAGE = 'You have already applied to this job with this email address';

export function createApplyService(deps: {
  jobs: JobsRepo;
  applications: ApplicationsRepo;
  storage: StorageService;
  queue: ResumeQueue;
  logger: Logger;
}) {
  const { jobs, applications, storage, queue, logger } = deps;

  return {
    /**
     * Validates, stores and enqueues an application. Never waits for parsing or AI work.
     * Returns the public application id.
     */
    async apply(input: {
      jobId: string;
      name: string;
      email: string;
      file: UploadedResume | undefined;
    }): Promise<string> {
      const job = await jobs.findById(input.jobId);
      if (!job) throw new NotFoundError('Job not found');
      if (job.status !== 'open') {
        throw new ConflictError('This job is no longer accepting applications', 'JOB_CLOSED');
      }

      if (!input.file) throw new BadRequestError('A resume file is required');
      const validation = validateResume(input.file);
      if (!validation.ok) throw new UnsupportedMediaTypeError(validation.reason);

      // Cheap pre-check for a friendly error; the unique constraint is the real guard.
      if (await applications.existsForJobAndEmail(job.id, input.email)) {
        throw new ConflictError(DUPLICATE_MESSAGE, 'DUPLICATE_APPLICATION');
      }

      const applicationId = crypto.randomUUID();
      const resumePath = `resumes/${job.id}/${applicationId}${RESUME_TYPES[validation.type].extension}`;
      const log = logger.child({ applicationId, jobId: job.id });

      await storage.save(resumePath, input.file.buffer);

      try {
        await applications.insert({
          id: applicationId,
          jobId: job.id,
          candidateName: input.name,
          candidateEmail: input.email,
          resumePath,
          resumeOriginalName: sanitizeFilename(input.file.originalname),
          processingStatus: 'queued',
        });
      } catch (err) {
        await storage.delete(resumePath).catch(() => undefined);
        if (isUniqueViolation(err, 'applications_job_email_unique')) {
          throw new ConflictError(DUPLICATE_MESSAGE, 'DUPLICATE_APPLICATION');
        }
        throw err;
      }

      try {
        await queue.enqueue(applicationId);
      } catch (err) {
        // Without a queued job the application would sit in "queued" forever, and the unique
        // constraint would stop the candidate re-applying. Roll back so they can simply retry.
        log.error({ err }, 'enqueue failed, rolling back application');
        await applications.deleteById(applicationId).catch(() => undefined);
        await storage.delete(resumePath).catch(() => undefined);
        throw new ServiceUnavailableError(
          'We could not accept your application right now. Please try again in a minute.',
        );
      }

      log.info('application received and queued');
      return applicationId;
    },
  };
}

export type ApplyService = ReturnType<typeof createApplyService>;
