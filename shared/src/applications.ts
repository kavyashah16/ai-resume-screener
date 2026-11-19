import { z } from 'zod';
import { emailSchema, paginationQuerySchema } from './common.js';
import {
  aiRecommendationSchema,
  processingStatusSchema,
  reviewStatusSchema,
  type AiRecommendation,
  type ProcessingStatus,
  type ReviewStatus,
} from './enums.js';

// ---------------------------------------------------------------------------
// Resume upload rules (shared so the client validates the same way)
// ---------------------------------------------------------------------------

export const RESUME_MAX_BYTES = 5 * 1024 * 1024;

export const RESUME_TYPES = {
  pdf: { mime: 'application/pdf', extension: '.pdf' },
  docx: {
    mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    extension: '.docx',
  },
} as const;
export type ResumeType = keyof typeof RESUME_TYPES;

export const RESUME_ACCEPT = Object.values(RESUME_TYPES)
  .flatMap((t) => [t.extension, t.mime])
  .join(',');

// ---------------------------------------------------------------------------
// Public: apply + status
// ---------------------------------------------------------------------------

/** Text fields of the multipart apply form (the file is validated separately). */
export const applyFieldsSchema = z.object({
  name: z.string().trim().min(1, 'Name is required').max(120),
  email: emailSchema,
});
export type ApplyFields = z.input<typeof applyFieldsSchema>;

export interface ApplyResponse {
  applicationId: string;
}

export const statusLookupSchema = z.object({
  applicationId: z.string().trim().max(100),
  email: z.string().trim().max(254),
});
export type StatusLookupInput = z.input<typeof statusLookupSchema>;

/** Candidate-friendly states. Deliberately coarse: no scores or AI output. */
export const CANDIDATE_STATUSES = [
  'received',
  'under_review',
  'shortlisted',
  'not_selected',
  'interview',
] as const;
export type CandidateStatus = (typeof CANDIDATE_STATUSES)[number];

export const CANDIDATE_PROCESSING_STATES = ['received', 'processing', 'processed'] as const;
export type CandidateProcessingState = (typeof CANDIDATE_PROCESSING_STATES)[number];

export interface CandidateStatusResponse {
  applicationId: string;
  jobTitle: string;
  submittedAt: string;
  processingState: CandidateProcessingState;
  status: CandidateStatus;
}

// ---------------------------------------------------------------------------
// Recruiter
// ---------------------------------------------------------------------------

export const listApplicationsQuerySchema = paginationQuerySchema.extend({
  reviewStatus: reviewStatusSchema.optional(),
  aiRecommendation: aiRecommendationSchema.optional(),
  processingStatus: processingStatusSchema.optional(),
});
/** Parsed query (page/pageSize always present). */
export type ListApplicationsQuery = z.output<typeof listApplicationsQuerySchema>;

export const reviewUpdateSchema = z.object({
  reviewStatus: reviewStatusSchema,
  reviewNote: z.string().trim().max(2000).nullable().optional(),
});
export type ReviewUpdateInput = z.input<typeof reviewUpdateSchema>;

export interface ApplicationListItemDto {
  id: string;
  candidateName: string;
  candidateEmail: string;
  processingStatus: ProcessingStatus;
  processingError: string | null;
  similarityScore: number | null;
  llmScore: number | null;
  finalScore: number | null;
  aiRecommendation: AiRecommendation | null;
  reviewStatus: ReviewStatus;
  createdAt: string;
}

export interface ApplicationListResponse {
  items: ApplicationListItemDto[];
  total: number;
  page: number;
  pageSize: number;
  /** Applications in this job still queued or processing (across all pages), for polling. */
  pendingCount: number;
}

export interface ApplicationDetailDto extends ApplicationListItemDto {
  job: { id: string; title: string };
  aiDecisionReason: string | null;
  strengths: string[];
  weaknesses: string[];
  interviewQuestions: string[];
  reviewNote: string | null;
  reviewedAt: string | null;
  resumeOriginalName: string;
  /** Authenticated download URL (same-origin, cookie auth). */
  resumeUrl: string;
  updatedAt: string;
}
