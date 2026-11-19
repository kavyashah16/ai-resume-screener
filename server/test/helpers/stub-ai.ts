import type { LlmAnalysis } from '../../src/ai/analysis-schema.js';
import type {
  EmbeddingProvider,
  EmbeddingRole,
  JsonGenerationRequest,
  LlmProvider,
} from '../../src/ai/types.js';

export const STUB_DIMENSIONS = 4;

/** Embeddings with a fixed, known cosine between job and resume. */
export class StubEmbeddings implements EmbeddingProvider {
  readonly id = 'stub-embeddings';
  readonly dimensions = STUB_DIMENSIONS;
  readonly calls: EmbeddingRole[] = [];
  /** Overrides per call; otherwise job=[1,0,0,0], resume=[0.7, sqrt(0.51),0,0] (cosine 0.7). */
  failWith: Error | undefined;

  embed(_text: string, role: EmbeddingRole): Promise<number[]> {
    this.calls.push(role);
    if (this.failWith) return Promise.reject(this.failWith);
    return Promise.resolve(role === 'job' ? [1, 0, 0, 0] : [0.7, Math.sqrt(0.51), 0, 0]);
  }
}

export const STUB_ANALYSIS: LlmAnalysis = {
  llm_score: 80,
  recommendation: 'shortlist',
  decision_reason:
    'Meets 4 of 5 required skills including Node.js and PostgreSQL. No production Kubernetes experience is shown, which the job requires.',
  strengths: ['Node.js', 'PostgreSQL', 'Leadership'],
  weaknesses: ['Kubernetes', 'Go', 'Cloud costs'],
  interview_questions: ['Q1?', 'Q2?', 'Q3?', 'Q4?'],
};

export class StubLlm implements LlmProvider {
  readonly id = 'stub-llm';
  readonly requests: JsonGenerationRequest[] = [];
  responses: string[] = [];
  failWith: Error | undefined;

  generateJson(request: JsonGenerationRequest): Promise<string> {
    this.requests.push(request);
    if (this.failWith) return Promise.reject(this.failWith);
    return Promise.resolve(this.responses.shift() ?? JSON.stringify(STUB_ANALYSIS));
  }
}
