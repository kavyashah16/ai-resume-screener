import {
  emailSchema,
  type CandidateProcessingState,
  type CandidateStatus,
  type CandidateStatusResponse,
  type ProcessingStatus,
  type ReviewStatus,
} from '@screener/shared';
import { z } from 'zod';
import { NotFoundError } from '../lib/errors.js';
import type { ApplicationsRepo } from '../repositories/applications-repo.js';

/** One message for every miss, so the endpoint cannot be used to probe IDs or emails. */
export const STATUS_NOT_FOUND = 'No application found for that ID and email address';

const uuidSchema = z.uuid();

/** Failed processing is an internal concern; the application itself was still received. */
export function toCandidateProcessingState(status: ProcessingStatus): CandidateProcessingState {
  switch (status) {
    case 'processing':
      return 'processing';
    case 'scored':
      return 'processed';
    case 'queued':
    case 'failed':
      return 'received';
  }
}

export function toCandidateStatus(
  review: ReviewStatus,
  processing: ProcessingStatus,
): CandidateStatus {
  switch (review) {
    case 'new':
      return processing === 'scored' ? 'under_review' : 'received';
    case 'shortlisted':
      return 'shortlisted';
    // "hired" is not one of the candidate-facing states; the recruiter contacts them directly.
    case 'interview':
    case 'hired':
      return 'interview';
    case 'rejected':
      return 'not_selected';
  }
}

export function createStatusService(applications: ApplicationsRepo) {
  return {
    async lookup(input: {
      applicationId: string;
      email: string;
    }): Promise<CandidateStatusResponse> {
      const id = uuidSchema.safeParse(input.applicationId);
      const email = emailSchema.safeParse(input.email);
      if (!id.success || !email.success) throw new NotFoundError(STATUS_NOT_FOUND);

      const row = await applications.findForCandidate(id.data, email.data);
      if (!row) throw new NotFoundError(STATUS_NOT_FOUND);

      // Built field by field: this response must never carry scores or AI output.
      return {
        applicationId: row.id,
        jobTitle: row.jobTitle,
        submittedAt: row.createdAt.toISOString(),
        processingState: toCandidateProcessingState(row.processingStatus),
        status: toCandidateStatus(row.reviewStatus, row.processingStatus),
      };
    },
  };
}

export type StatusService = ReturnType<typeof createStatusService>;
