import type { AiRecommendation, ProcessingStatus, ReviewStatus } from '@screener/shared';
import { and, asc, count, eq, getTableColumns, inArray, sql } from 'drizzle-orm';
import type { Db } from '../db/client.js';
import { applications, jobs, type Application, type NewApplication } from '../db/schema.js';

/** List columns: no resume text or embedding. */
const listColumns = {
  id: applications.id,
  candidateName: applications.candidateName,
  candidateEmail: applications.candidateEmail,
  processingStatus: applications.processingStatus,
  processingError: applications.processingError,
  similarityScore: applications.similarityScore,
  llmScore: applications.llmScore,
  finalScore: applications.finalScore,
  aiRecommendation: applications.aiRecommendation,
  reviewStatus: applications.reviewStatus,
  createdAt: applications.createdAt,
};

export type ApplicationListRow = {
  [K in keyof typeof listColumns]: Application[K];
};

export type ApplicationDetailRow = Omit<Application, 'resumeEmbedding' | 'resumeText'> & {
  jobTitle: string;
};

export interface ScoredResult {
  resumeText: string;
  resumeEmbedding: number[];
  similarityScore: number;
  llmScore: number;
  finalScore: number;
  aiRecommendation: AiRecommendation;
  aiDecisionReason: string;
  strengths: string[];
  weaknesses: string[];
  interviewQuestions: string[];
}

export function createApplicationsRepo(db: Db) {
  const ownedBy = (applicationId: string, recruiterId: string) =>
    and(eq(applications.id, applicationId), eq(jobs.recruiterId, recruiterId));

  return {
    async existsForJobAndEmail(jobId: string, email: string): Promise<boolean> {
      const [row] = await db
        .select({ id: applications.id })
        .from(applications)
        .where(and(eq(applications.jobId, jobId), eq(applications.candidateEmail, email)))
        .limit(1);
      return row !== undefined;
    },

    async insert(input: NewApplication & { id: string }): Promise<void> {
      await db.insert(applications).values(input);
    },

    async deleteById(id: string): Promise<void> {
      await db.delete(applications).where(eq(applications.id, id));
    },

    // ----- recruiter -----

    async listForJob(
      jobId: string,
      opts: {
        page: number;
        pageSize: number;
        reviewStatus?: ReviewStatus | undefined;
        aiRecommendation?: AiRecommendation | undefined;
        processingStatus?: ProcessingStatus | undefined;
      },
    ): Promise<{ rows: ApplicationListRow[]; total: number; pendingCount: number }> {
      const where = and(
        eq(applications.jobId, jobId),
        opts.reviewStatus ? eq(applications.reviewStatus, opts.reviewStatus) : undefined,
        opts.aiRecommendation
          ? eq(applications.aiRecommendation, opts.aiRecommendation)
          : undefined,
        opts.processingStatus
          ? eq(applications.processingStatus, opts.processingStatus)
          : undefined,
      );
      const [rows, [totalRow], [pendingRow]] = await Promise.all([
        db
          .select(listColumns)
          .from(applications)
          .where(where)
          .orderBy(
            sql`${applications.finalScore} desc nulls last`,
            asc(applications.createdAt),
            asc(applications.id),
          )
          .limit(opts.pageSize)
          .offset((opts.page - 1) * opts.pageSize),
        db.select({ value: count() }).from(applications).where(where),
        db
          .select({ value: count() })
          .from(applications)
          .where(
            and(
              eq(applications.jobId, jobId),
              inArray(applications.processingStatus, ['queued', 'processing']),
            ),
          ),
      ]);
      return { rows, total: totalRow?.value ?? 0, pendingCount: pendingRow?.value ?? 0 };
    },

    async findDetailForRecruiter(
      applicationId: string,
      recruiterId: string,
    ): Promise<ApplicationDetailRow | undefined> {
      const { resumeEmbedding: _e, resumeText: _t, ...columns } = getTableColumns(applications);
      const [row] = await db
        .select({ ...columns, jobTitle: jobs.title })
        .from(applications)
        .innerJoin(jobs, eq(jobs.id, applications.jobId))
        .where(ownedBy(applicationId, recruiterId))
        .limit(1);
      return row;
    },

    async updateReview(
      applicationId: string,
      input: { reviewStatus: ReviewStatus; reviewNote?: string | null | undefined },
    ): Promise<void> {
      await db
        .update(applications)
        .set({
          reviewStatus: input.reviewStatus,
          ...(input.reviewNote !== undefined ? { reviewNote: input.reviewNote } : {}),
          reviewedAt: new Date(),
        })
        .where(eq(applications.id, applicationId));
    },

    /** failed -> queued. Returns false if the application was not in the failed state. */
    async markRequeued(applicationId: string): Promise<boolean> {
      const rows = await db
        .update(applications)
        .set({ processingStatus: 'queued', processingError: null })
        .where(and(eq(applications.id, applicationId), eq(applications.processingStatus, 'failed')))
        .returning({ id: applications.id });
      return rows.length > 0;
    },

    // ----- candidate -----

    async findForCandidate(
      applicationId: string,
      email: string,
    ): Promise<
      | {
          id: string;
          createdAt: Date;
          processingStatus: ProcessingStatus;
          reviewStatus: ReviewStatus;
          jobTitle: string;
        }
      | undefined
    > {
      const [row] = await db
        .select({
          id: applications.id,
          createdAt: applications.createdAt,
          processingStatus: applications.processingStatus,
          reviewStatus: applications.reviewStatus,
          jobTitle: jobs.title,
        })
        .from(applications)
        .innerJoin(jobs, eq(jobs.id, applications.jobId))
        .where(and(eq(applications.id, applicationId), eq(applications.candidateEmail, email)))
        .limit(1);
      return row;
    },

    // ----- worker -----

    async findForProcessing(
      applicationId: string,
    ): Promise<Pick<Application, 'id' | 'jobId' | 'resumePath' | 'processingStatus'> | undefined> {
      const [row] = await db
        .select({
          id: applications.id,
          jobId: applications.jobId,
          resumePath: applications.resumePath,
          processingStatus: applications.processingStatus,
        })
        .from(applications)
        .where(eq(applications.id, applicationId))
        .limit(1);
      return row;
    },

    async markProcessing(applicationId: string): Promise<void> {
      await db
        .update(applications)
        .set({ processingStatus: 'processing', processingError: null })
        .where(eq(applications.id, applicationId));
    },

    /** Saves the resume text early so a later failure still leaves it available. */
    async saveResumeText(applicationId: string, resumeText: string): Promise<void> {
      await db.update(applications).set({ resumeText }).where(eq(applications.id, applicationId));
    },

    async saveScored(applicationId: string, result: ScoredResult): Promise<void> {
      await db
        .update(applications)
        .set({ ...result, processingStatus: 'scored', processingError: null })
        .where(eq(applications.id, applicationId));
    },

    async markFailed(applicationId: string, error: string): Promise<void> {
      await db
        .update(applications)
        .set({ processingStatus: 'failed', processingError: error })
        .where(eq(applications.id, applicationId));
    },
  };
}

export type ApplicationsRepo = ReturnType<typeof createApplicationsRepo>;
