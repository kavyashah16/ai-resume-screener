import { and, count, desc, eq, sql, type SQL } from 'drizzle-orm';
import type { JobStatus } from '@screener/shared';
import type { Db } from '../db/client.js';
import { applications, jobs, type Job } from '../db/schema.js';

/** Every job column except the (large) embedding. */
const jobColumns = {
  id: jobs.id,
  recruiterId: jobs.recruiterId,
  title: jobs.title,
  description: jobs.description,
  requirements: jobs.requirements,
  status: jobs.status,
  embeddingUpdatedAt: jobs.embeddingUpdatedAt,
  createdAt: jobs.createdAt,
  updatedAt: jobs.updatedAt,
};

export type JobRow = Omit<Job, 'embedding'>;

const applicationCounts = {
  total: sql<number>`count(${applications.id})::int`,
  pending: sql<number>`(count(*) filter (where ${applications.processingStatus} in ('queued', 'processing')))::int`,
  scored: sql<number>`(count(*) filter (where ${applications.processingStatus} = 'scored'))::int`,
  failed: sql<number>`(count(*) filter (where ${applications.processingStatus} = 'failed'))::int`,
};

export interface JobWithCounts extends JobRow {
  applicationCounts: { total: number; pending: number; scored: number; failed: number };
}

export interface JobPatch {
  title?: string;
  description?: string;
  requirements?: string;
  status?: JobStatus;
  embedding?: number[] | null;
  embeddingUpdatedAt?: Date | null;
}

export function createJobsRepo(db: Db) {
  async function selectWithCounts(where: SQL | undefined, limit: number, offset: number) {
    const rows = await db
      .select({ ...jobColumns, ...applicationCounts })
      .from(jobs)
      .leftJoin(applications, eq(applications.jobId, jobs.id))
      .where(where)
      .groupBy(jobs.id)
      .orderBy(desc(jobs.createdAt))
      .limit(limit)
      .offset(offset);
    return rows.map(({ total, pending, scored, failed, ...job }) => ({
      ...job,
      applicationCounts: { total, pending, scored, failed },
    }));
  }

  return {
    async listByRecruiter(
      recruiterId: string,
      opts: { page: number; pageSize: number; status?: JobStatus | undefined },
    ): Promise<{ rows: JobWithCounts[]; total: number }> {
      const where = and(
        eq(jobs.recruiterId, recruiterId),
        opts.status ? eq(jobs.status, opts.status) : undefined,
      );
      const [rows, [totalRow]] = await Promise.all([
        selectWithCounts(where, opts.pageSize, (opts.page - 1) * opts.pageSize),
        db.select({ value: count() }).from(jobs).where(where),
      ]);
      return { rows, total: totalRow?.value ?? 0 };
    },

    async findForRecruiter(id: string, recruiterId: string): Promise<JobWithCounts | undefined> {
      const [row] = await selectWithCounts(
        and(eq(jobs.id, id), eq(jobs.recruiterId, recruiterId)),
        1,
        0,
      );
      return row;
    },

    async insert(input: {
      recruiterId: string;
      title: string;
      description: string;
      requirements: string;
      status: JobStatus;
    }): Promise<JobRow> {
      const [row] = await db.insert(jobs).values(input).returning(jobColumns);
      if (!row) throw new Error('insert returned no row');
      return row;
    },

    async update(id: string, recruiterId: string, patch: JobPatch): Promise<boolean> {
      const rows = await db
        .update(jobs)
        .set(patch)
        .where(and(eq(jobs.id, id), eq(jobs.recruiterId, recruiterId)))
        .returning({ id: jobs.id });
      return rows.length > 0;
    },

    /** Deletes the job (applications cascade) and returns the resume paths to clean up. */
    async delete(
      id: string,
      recruiterId: string,
    ): Promise<{ deleted: boolean; resumePaths: string[] }> {
      return db.transaction(async (tx) => {
        const [job] = await tx
          .select({ id: jobs.id })
          .from(jobs)
          .where(and(eq(jobs.id, id), eq(jobs.recruiterId, recruiterId)))
          .for('update');
        if (!job) return { deleted: false, resumePaths: [] };
        const paths = await tx
          .select({ path: applications.resumePath })
          .from(applications)
          .where(eq(applications.jobId, id));
        await tx.delete(jobs).where(eq(jobs.id, id));
        return { deleted: true, resumePaths: paths.map((p) => p.path) };
      });
    },

    async listOpen(opts: {
      page: number;
      pageSize: number;
    }): Promise<{ rows: JobRow[]; total: number }> {
      const where = eq(jobs.status, 'open');
      const [rows, [totalRow]] = await Promise.all([
        db
          .select(jobColumns)
          .from(jobs)
          .where(where)
          .orderBy(desc(jobs.createdAt))
          .limit(opts.pageSize)
          .offset((opts.page - 1) * opts.pageSize),
        db.select({ value: count() }).from(jobs).where(where),
      ]);
      return { rows, total: totalRow?.value ?? 0 };
    },

    async findById(id: string): Promise<JobRow | undefined> {
      const [row] = await db.select(jobColumns).from(jobs).where(eq(jobs.id, id)).limit(1);
      return row;
    },

    /** Full row including the cached embedding (worker only). */
    async findWithEmbedding(id: string): Promise<Job | undefined> {
      const [row] = await db.select().from(jobs).where(eq(jobs.id, id)).limit(1);
      return row;
    },

    /**
     * Caches the job embedding, but only if the text it was computed from is still current.
     * Protects against a recruiter editing the job while the worker is embedding it.
     */
    async saveEmbeddingIfUnchanged(
      id: string,
      embedding: number[],
      source: { description: string; requirements: string; title: string },
    ): Promise<boolean> {
      const rows = await db
        .update(jobs)
        // Raw SQL so this does not bump updated_at via $onUpdate.
        .set({ embedding, embeddingUpdatedAt: new Date(), updatedAt: sql`${jobs.updatedAt}` })
        .where(
          and(
            eq(jobs.id, id),
            eq(jobs.title, source.title),
            eq(jobs.description, source.description),
            eq(jobs.requirements, source.requirements),
          ),
        )
        .returning({ id: jobs.id });
      return rows.length > 0;
    },
  };
}

export type JobsRepo = ReturnType<typeof createJobsRepo>;
