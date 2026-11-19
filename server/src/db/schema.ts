import {
  AI_RECOMMENDATIONS,
  JOB_STATUSES,
  PROCESSING_STATUSES,
  REVIEW_STATUSES,
} from '@screener/shared';

import {
  doublePrecision,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  text,
  timestamp,
  unique,
  uuid,
} from 'drizzle-orm/pg-core';

export const jobStatusEnum = pgEnum('job_status', JOB_STATUSES);
export const processingStatusEnum = pgEnum('processing_status', PROCESSING_STATUSES);
export const reviewStatusEnum = pgEnum('review_status', REVIEW_STATUSES);
export const aiRecommendationEnum = pgEnum('ai_recommendation', AI_RECOMMENDATIONS);

const createdAt = () => timestamp('created_at', { withTimezone: true }).notNull().defaultNow();
const updatedAt = () =>
  timestamp('updated_at', { withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date());

export const users = pgTable('users', {
  id: uuid('id').primaryKey().defaultRandom(),
  // Always stored lower-cased (normalized by the shared email schema).
  email: text('email').notNull().unique(),
  passwordHash: text('password_hash').notNull(),
  name: text('name').notNull(),
  createdAt: createdAt(),
});

export const jobs = pgTable(
  'jobs',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    recruiterId: uuid('recruiter_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    title: text('title').notNull(),
    description: text('description').notNull(),
    requirements: text('requirements').notNull(),
    status: jobStatusEnum('status').notNull().default('open'),
    /** Cached job embedding. Cleared when description/requirements change; recomputed lazily. */
    embedding: doublePrecision('embedding').array(),
    embeddingUpdatedAt: timestamp('embedding_updated_at', { withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index('jobs_recruiter_created_idx').on(t.recruiterId, t.createdAt.desc()),
    index('jobs_status_created_idx').on(t.status, t.createdAt.desc()),
  ],
);

export const applications = pgTable(
  'applications',
  {
    /** Public application ID given to the candidate. */
    id: uuid('id').primaryKey().defaultRandom(),
    jobId: uuid('job_id')
      .notNull()
      .references(() => jobs.id, { onDelete: 'cascade' }),
    candidateName: text('candidate_name').notNull(),
    // Always stored lower-cased.
    candidateEmail: text('candidate_email').notNull(),
    resumePath: text('resume_path').notNull(),
    resumeOriginalName: text('resume_original_name').notNull(),
    resumeText: text('resume_text'),
    resumeEmbedding: doublePrecision('resume_embedding').array(),

    processingStatus: processingStatusEnum('processing_status').notNull().default('queued'),
    processingError: text('processing_error'),

    similarityScore: doublePrecision('similarity_score'),
    llmScore: integer('llm_score'),
    finalScore: doublePrecision('final_score'),

    aiRecommendation: aiRecommendationEnum('ai_recommendation'),
    aiDecisionReason: text('ai_decision_reason'),
    strengths: jsonb('strengths').$type<string[]>(),
    weaknesses: jsonb('weaknesses').$type<string[]>(),
    interviewQuestions: jsonb('interview_questions').$type<string[]>(),

    reviewStatus: reviewStatusEnum('review_status').notNull().default('new'),
    reviewNote: text('review_note'),
    reviewedAt: timestamp('reviewed_at', { withTimezone: true }),

    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    unique('applications_job_email_unique').on(t.jobId, t.candidateEmail),
    // Ranked list per job. NULLS LAST keeps unscored applications at the bottom.
    index('applications_job_final_score_idx').on(t.jobId, t.finalScore.desc().nullsLast()),
    // Candidate status lookup (id + email). id is already the PK, so this mostly helps
    // index-only lookups; kept because the brief asks for it explicitly.
    index('applications_id_email_idx').on(t.id, t.candidateEmail),
    index('applications_job_created_idx').on(t.jobId, t.createdAt),
  ],
);

export type User = typeof users.$inferSelect;
export type Job = typeof jobs.$inferSelect;
export type NewJob = typeof jobs.$inferInsert;
export type Application = typeof applications.$inferSelect;
export type NewApplication = typeof applications.$inferInsert;

/** Postgres unique_violation. */
export const PG_UNIQUE_VIOLATION = '23505';
