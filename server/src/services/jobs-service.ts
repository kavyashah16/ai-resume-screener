import type { JobDto, JobStatus, Paginated, PublicJobDto } from '@screener/shared';
import { NotFoundError } from '../lib/errors.js';
import type { Logger } from '../lib/logger.js';
import type { JobPatch, JobRow, JobsRepo, JobWithCounts } from '../repositories/jobs-repo.js';
import type { StorageService } from '../storage/storage-service.js';

export function toJobDto(job: JobWithCounts): JobDto {
  return {
    id: job.id,
    title: job.title,
    description: job.description,
    requirements: job.requirements,
    status: job.status,
    createdAt: job.createdAt.toISOString(),
    updatedAt: job.updatedAt.toISOString(),
    applicationCounts: job.applicationCounts,
  };
}

export function toPublicJobDto(job: JobRow): PublicJobDto {
  return {
    id: job.id,
    title: job.title,
    description: job.description,
    requirements: job.requirements,
    status: job.status,
    createdAt: job.createdAt.toISOString(),
  };
}

interface JobFields {
  title: string;
  description: string;
  requirements: string;
  status: JobStatus;
}

export function createJobsService(deps: {
  jobs: JobsRepo;
  storage: StorageService;
  logger: Logger;
}) {
  const { jobs, storage, logger } = deps;

  async function getOwned(id: string, recruiterId: string): Promise<JobWithCounts> {
    const job = await jobs.findForRecruiter(id, recruiterId);
    // 404 (not 403) for other recruiters' jobs, so ids can't be probed.
    if (!job) throw new NotFoundError('Job not found');
    return job;
  }

  return {
    async list(
      recruiterId: string,
      query: { page: number; pageSize: number; status?: JobStatus | undefined },
    ): Promise<Paginated<JobDto>> {
      const { rows, total } = await jobs.listByRecruiter(recruiterId, query);
      return { items: rows.map(toJobDto), total, page: query.page, pageSize: query.pageSize };
    },

    async get(id: string, recruiterId: string): Promise<JobDto> {
      return toJobDto(await getOwned(id, recruiterId));
    },

    async create(recruiterId: string, input: JobFields): Promise<JobDto> {
      const job = await jobs.insert({ recruiterId, ...input });
      return toJobDto({
        ...job,
        applicationCounts: { total: 0, pending: 0, scored: 0, failed: 0 },
      });
    },

    async update(id: string, recruiterId: string, input: Partial<JobFields>): Promise<JobDto> {
      const current = await getOwned(id, recruiterId);
      const patch: JobPatch = { ...input };

      // The embedding is computed from the job text; drop the cache when that text changes.
      const textChanged = (['title', 'description', 'requirements'] as const).some(
        (field) => input[field] !== undefined && input[field] !== current[field],
      );
      if (textChanged) {
        patch.embedding = null;
        patch.embeddingUpdatedAt = null;
      }

      await jobs.update(id, recruiterId, patch);
      return toJobDto(await getOwned(id, recruiterId));
    },

    async delete(id: string, recruiterId: string): Promise<void> {
      const { deleted, resumePaths } = await jobs.delete(id, recruiterId);
      if (!deleted) throw new NotFoundError('Job not found');

      // Best effort: the rows are gone; a leftover file is not worth failing the request.
      const results = await Promise.allSettled(resumePaths.map((p) => storage.delete(p)));
      const failed = results.filter((r) => r.status === 'rejected').length;
      if (failed > 0) logger.warn({ jobId: id, failed }, 'failed to delete some resume files');
    },

    async listPublic(query: { page: number; pageSize: number }): Promise<Paginated<PublicJobDto>> {
      const { rows, total } = await jobs.listOpen(query);
      return { items: rows.map(toPublicJobDto), total, page: query.page, pageSize: query.pageSize };
    },

    /** Closed jobs are still shown (with status) so old links explain why applying is disabled. */
    async getPublic(id: string): Promise<PublicJobDto> {
      const job = await jobs.findById(id);
      if (!job) throw new NotFoundError('Job not found');
      return toPublicJobDto(job);
    },
  };
}

export type JobsService = ReturnType<typeof createJobsService>;
