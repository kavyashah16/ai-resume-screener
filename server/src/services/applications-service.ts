import type {
  AiRecommendation,
  ApplicationDetailDto,
  ApplicationListItemDto,
  ApplicationListResponse,
  ProcessingStatus,
  ReviewStatus,
} from '@screener/shared';
import { ConflictError, NotFoundError } from '../lib/errors.js';
import { mimeTypeFor, resumeTypeFromPath } from '../lib/file-type.js';
import type { Logger } from '../lib/logger.js';
import type { ResumeQueue } from '../queue/resume-queue.js';
import type {
  ApplicationDetailRow,
  ApplicationListRow,
  ApplicationsRepo,
} from '../repositories/applications-repo.js';
import type { JobsRepo } from '../repositories/jobs-repo.js';
import type { StorageService } from '../storage/storage-service.js';

function toListItem(row: ApplicationListRow): ApplicationListItemDto {
  return {
    id: row.id,
    candidateName: row.candidateName,
    candidateEmail: row.candidateEmail,
    processingStatus: row.processingStatus,
    processingError: row.processingError,
    similarityScore: row.similarityScore,
    llmScore: row.llmScore,
    finalScore: row.finalScore,
    aiRecommendation: row.aiRecommendation,
    reviewStatus: row.reviewStatus,
    createdAt: row.createdAt.toISOString(),
  };
}

function toDetail(row: ApplicationDetailRow): ApplicationDetailDto {
  return {
    ...toListItem(row),
    job: { id: row.jobId, title: row.jobTitle },
    aiDecisionReason: row.aiDecisionReason,
    strengths: row.strengths ?? [],
    weaknesses: row.weaknesses ?? [],
    interviewQuestions: row.interviewQuestions ?? [],
    reviewNote: row.reviewNote,
    reviewedAt: row.reviewedAt?.toISOString() ?? null,
    resumeOriginalName: row.resumeOriginalName,
    resumeUrl: `/api/applications/${row.id}/resume`,
    updatedAt: row.updatedAt.toISOString(),
  };
}

export function createApplicationsService(deps: {
  applications: ApplicationsRepo;
  jobs: JobsRepo;
  storage: StorageService;
  queue: ResumeQueue;
  logger: Logger;
}) {
  const { applications, jobs, storage, queue, logger } = deps;

  async function getOwned(id: string, recruiterId: string): Promise<ApplicationDetailRow> {
    const row = await applications.findDetailForRecruiter(id, recruiterId);
    if (!row) throw new NotFoundError('Application not found');
    return row;
  }

  return {
    async listForJob(
      jobId: string,
      recruiterId: string,
      query: {
        page: number;
        pageSize: number;
        reviewStatus?: ReviewStatus | undefined;
        aiRecommendation?: AiRecommendation | undefined;
        processingStatus?: ProcessingStatus | undefined;
      },
    ): Promise<ApplicationListResponse> {
      if (!(await jobs.findForRecruiter(jobId, recruiterId))) {
        throw new NotFoundError('Job not found');
      }
      const { rows, total, pendingCount } = await applications.listForJob(jobId, query);
      return {
        items: rows.map(toListItem),
        total,
        page: query.page,
        pageSize: query.pageSize,
        pendingCount,
      };
    },

    async getDetail(id: string, recruiterId: string): Promise<ApplicationDetailDto> {
      return toDetail(await getOwned(id, recruiterId));
    },

    /** Recruiter decision. Independent of processing status and of the AI recommendation. */
    async review(
      id: string,
      recruiterId: string,
      input: { reviewStatus: ReviewStatus; reviewNote?: string | null | undefined },
    ): Promise<ApplicationDetailDto> {
      await getOwned(id, recruiterId);
      await applications.updateReview(id, input);
      return toDetail(await getOwned(id, recruiterId));
    },

    async retry(id: string, recruiterId: string): Promise<ApplicationDetailDto> {
      const row = await getOwned(id, recruiterId);
      if (row.processingStatus !== 'failed') {
        throw new ConflictError('Only failed applications can be retried');
      }
      if (!(await applications.markRequeued(id))) {
        throw new ConflictError('Only failed applications can be retried');
      }
      try {
        await queue.requeue(id);
      } catch (err) {
        logger.error({ err, applicationId: id }, 'retry enqueue failed');
        await applications.markFailed(id, row.processingError ?? 'Retry could not be queued');
        throw err;
      }
      logger.info({ applicationId: id }, 'application re-queued by recruiter');
      return toDetail(await getOwned(id, recruiterId));
    },

    async getResume(
      id: string,
      recruiterId: string,
    ): Promise<{ data: Buffer; filename: string; mimeType: string }> {
      const row = await getOwned(id, recruiterId);
      const type = resumeTypeFromPath(row.resumePath);
      if (!type) throw new NotFoundError('Resume not found');
      const data = await storage.read(row.resumePath).catch(() => {
        throw new NotFoundError('Resume file not found');
      });
      return { data, filename: row.resumeOriginalName, mimeType: mimeTypeFor(type) };
    },
  };
}

export type ApplicationsService = ReturnType<typeof createApplicationsService>;
