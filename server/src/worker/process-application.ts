import { analyzeCandidate } from '../ai/analysis-service.js';
import { PermanentAiError, type EmbeddingProvider, type LlmProvider } from '../ai/types.js';
import { resumeTypeFromPath } from '../lib/file-type.js';
import type { Logger } from '../lib/logger.js';
import { blendScores, cosineSimilarity, normalizeSimilarity } from '../lib/scoring.js';
import type { ApplicationsRepo } from '../repositories/applications-repo.js';
import type { JobsRepo } from '../repositories/jobs-repo.js';
import { StorageNotFoundError, type StorageService } from '../storage/storage-service.js';
import { extractResumeText, ResumeExtractionError } from './extract-text.js';

export interface ProcessorDeps {
  applications: ApplicationsRepo;
  jobs: JobsRepo;
  storage: StorageService;
  embeddings: EmbeddingProvider;
  llm: LlmProvider;
  logger: Logger;
}

export type ProcessOutcome = 'scored' | 'skipped';

/** A failure that retrying cannot fix. The worker fails the job without further attempts. */
export class PermanentProcessingError extends Error {
  constructor(message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.name = 'PermanentProcessingError';
  }
}

export function isPermanentError(err: unknown): boolean {
  return (
    err instanceof PermanentProcessingError ||
    err instanceof PermanentAiError ||
    err instanceof ResumeExtractionError
  );
}

export function jobText(job: { title: string; description: string; requirements: string }) {
  return `${job.title}\n\n${job.description}\n\nRequirements:\n${job.requirements}`;
}

/**
 * Processes one application end to end. Idempotent: every write is a full overwrite of the
 * application's AI fields, so a BullMQ retry (or a recruiter "Retry") simply recomputes.
 */
export function createApplicationProcessor(deps: ProcessorDeps) {
  const { applications, jobs, storage, embeddings, llm } = deps;

  return async function processApplication(applicationId: string): Promise<ProcessOutcome> {
    const log = deps.logger.child({ applicationId });

    const app = await applications.findForProcessing(applicationId);
    if (!app) {
      // Deleted with its job after being queued. Nothing to do.
      log.warn({ step: 'load' }, 'application not found, skipping');
      return 'skipped';
    }
    if (app.processingStatus === 'scored') {
      log.info({ step: 'load' }, 'application already scored, skipping');
      return 'skipped';
    }

    await applications.markProcessing(applicationId);
    log.info({ step: 'start', jobId: app.jobId }, 'processing started');

    // 1. Load + extract text
    const type = resumeTypeFromPath(app.resumePath);
    if (!type) throw new PermanentProcessingError('Unsupported stored resume type');
    let file: Buffer;
    try {
      file = await storage.read(app.resumePath);
    } catch (err) {
      if (err instanceof StorageNotFoundError) {
        throw new PermanentProcessingError('The resume file is missing from storage', {
          cause: err,
        });
      }
      throw err;
    }
    const resumeText = await extractResumeText(file, type);
    await applications.saveResumeText(applicationId, resumeText);
    log.info({ step: 'extract', chars: resumeText.length, fileType: type }, 'text extracted');

    // 2. Embeddings (job embedding cached on the job row)
    const job = await jobs.findWithEmbedding(app.jobId);
    if (!job) {
      log.warn({ step: 'job' }, 'job not found, skipping');
      return 'skipped';
    }
    let jobEmbedding = job.embedding;
    if (jobEmbedding?.length === embeddings.dimensions) {
      log.info({ step: 'job-embedding', cached: true }, 'using cached job embedding');
    } else {
      jobEmbedding = await embeddings.embed(jobText(job), 'job');
      const saved = await jobs.saveEmbeddingIfUnchanged(job.id, jobEmbedding, job);
      log.info(
        { step: 'job-embedding', cached: false, saved, provider: embeddings.id },
        'job embedding computed',
      );
    }
    const resumeEmbedding = await embeddings.embed(resumeText, 'resume');
    log.info({ step: 'resume-embedding', provider: embeddings.id }, 'resume embedded');

    // 3. Similarity
    const cosine = cosineSimilarity(jobEmbedding, resumeEmbedding);
    const similarityScore = normalizeSimilarity(cosine);
    log.info({ step: 'similarity', cosine, similarityScore }, 'similarity computed');

    // 4. LLM analysis
    const analysis = await analyzeCandidate(
      llm,
      {
        jobTitle: job.title,
        jobDescription: job.description,
        jobRequirements: job.requirements,
        resumeText,
      },
      log,
    );
    log.info(
      {
        step: 'llm',
        provider: llm.id,
        llmScore: analysis.llm_score,
        recommendation: analysis.recommendation,
      },
      'llm analysis done',
    );

    // 5. Blend + save
    const finalScore = blendScores(similarityScore, analysis.llm_score);
    await applications.saveScored(applicationId, {
      resumeText,
      resumeEmbedding,
      similarityScore,
      llmScore: analysis.llm_score,
      finalScore,
      aiRecommendation: analysis.recommendation,
      aiDecisionReason: analysis.decision_reason,
      strengths: analysis.strengths,
      weaknesses: analysis.weaknesses,
      interviewQuestions: analysis.interview_questions,
    });
    log.info({ step: 'done', finalScore }, 'application scored');
    return 'scored';
  };
}

export type ApplicationProcessor = ReturnType<typeof createApplicationProcessor>;
