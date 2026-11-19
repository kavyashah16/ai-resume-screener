import { z } from 'zod';
import { paginationQuerySchema } from './common.js';
import { jobStatusSchema, type JobStatus } from './enums.js';

const longText = (label: string) =>
  z
    .string()
    .trim()
    .min(1, `${label} is required`)
    .max(20_000, `${label} must be at most 20,000 characters`);

/** No defaults here: `.partial()` would otherwise apply them on PATCH. */
const jobFieldsSchema = z.object({
  title: z.string().trim().min(1, 'Title is required').max(200),
  description: longText('Description'),
  requirements: longText('Requirements'),
  status: jobStatusSchema,
});

export const createJobSchema = jobFieldsSchema.extend({ status: jobStatusSchema.default('open') });
export type CreateJobInput = z.input<typeof createJobSchema>;

export const updateJobSchema = jobFieldsSchema
  .partial()
  // Zod omits absent keys, so an empty object means nothing to update.
  .refine((v) => Object.keys(v).length > 0, 'Provide at least one field');
export type UpdateJobInput = z.input<typeof updateJobSchema>;

export const listJobsQuerySchema = paginationQuerySchema.extend({
  status: jobStatusSchema.optional(),
});

/** Recruiter view of a job. */
export interface JobDto {
  id: string;
  title: string;
  description: string;
  requirements: string;
  status: JobStatus;
  createdAt: string;
  updatedAt: string;
  applicationCounts: {
    total: number;
    /** queued + processing */
    pending: number;
    scored: number;
    failed: number;
  };
}

/** Candidate-facing view of a job. */
export interface PublicJobDto {
  id: string;
  title: string;
  description: string;
  requirements: string;
  status: JobStatus;
  createdAt: string;
}
