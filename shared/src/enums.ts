import { z } from 'zod';

/**
 * Domain enums. The tuples are the single source of truth: the Drizzle pgEnums, the Zod
 * validators and the client all derive from them.
 */
export const JOB_STATUSES = ['open', 'closed'] as const;
export const jobStatusSchema = z.enum(JOB_STATUSES);
export type JobStatus = z.infer<typeof jobStatusSchema>;

/** System state of the AI pipeline. Never set by a recruiter. */
export const PROCESSING_STATUSES = ['queued', 'processing', 'scored', 'failed'] as const;
export const processingStatusSchema = z.enum(PROCESSING_STATUSES);
export type ProcessingStatus = z.infer<typeof processingStatusSchema>;

/** The recruiter's decision. The AI never changes this. */
export const REVIEW_STATUSES = ['new', 'shortlisted', 'rejected', 'interview', 'hired'] as const;
export const reviewStatusSchema = z.enum(REVIEW_STATUSES);
export type ReviewStatus = z.infer<typeof reviewStatusSchema>;

/** AI suggestion only. */
export const AI_RECOMMENDATIONS = ['shortlist', 'reject', 'review'] as const;
export const aiRecommendationSchema = z.enum(AI_RECOMMENDATIONS);
export type AiRecommendation = z.infer<typeof aiRecommendationSchema>;
