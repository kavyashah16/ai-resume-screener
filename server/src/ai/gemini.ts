import { ApiError, GoogleGenAI, type HttpOptions } from '@google/genai';
import { pipelineConfig } from '../config/pipeline.js';
import {
  PermanentAiError,
  type EmbeddingProvider,
  type EmbeddingRole,
  type JsonGenerationRequest,
  type LlmProvider,
} from './types.js';

/**
 * Status codes that retrying cannot fix: bad request, bad/missing API key, permission,
 * unknown model. 408/429/5xx are retried by the SDK and then by BullMQ.
 */
const PERMANENT_STATUSES = new Set([400, 401, 403, 404]);

function translateError(err: unknown, what: string): never {
  if (err instanceof ApiError && PERMANENT_STATUSES.has(err.status)) {
    throw new PermanentAiError(`Gemini ${what} failed (${err.status}): ${err.message}`, {
      cause: err,
    });
  }
  throw err;
}

function httpOptions(timeout: number): HttpOptions {
  return { timeout, retryOptions: { ...pipelineConfig.sdkRetry } };
}

export function createGeminiClient(apiKey: string): GoogleGenAI {
  return new GoogleGenAI({ apiKey });
}

/**
 * gemini-embedding-001 takes a `taskType`; gemini-embedding-2 does not and expects the task as
 * a text prefix instead (per the Gemini embeddings docs). The job is the "query" and the resume
 * the "document" being matched against it.
 */
function usesTaskType(model: string): boolean {
  return model.includes('embedding-001');
}

export class GeminiEmbeddingProvider implements EmbeddingProvider {
  readonly id: string;

  constructor(
    private readonly client: GoogleGenAI,
    private readonly model: string,
    readonly dimensions: number,
  ) {
    this.id = `${model}@${dimensions}`;
  }

  async embed(text: string, role: EmbeddingRole): Promise<number[]> {
    const input = text.slice(0, pipelineConfig.embeddingMaxChars(this.model));
    const taskType = usesTaskType(this.model);
    const contents = taskType
      ? input
      : role === 'job'
        ? `task: search result | query: ${input}`
        : `title: none | text: ${input}`;

    let values: number[] | undefined;
    try {
      const res = await this.client.models.embedContent({
        model: this.model,
        contents,
        config: {
          outputDimensionality: this.dimensions,
          ...(taskType
            ? { taskType: role === 'job' ? 'RETRIEVAL_QUERY' : 'RETRIEVAL_DOCUMENT' }
            : {}),
          httpOptions: httpOptions(pipelineConfig.embeddingTimeoutMs),
        },
      });
      values = res.embeddings?.[0]?.values;
    } catch (err) {
      translateError(err, 'embedding');
    }

    if (!values || values.length !== this.dimensions) {
      throw new PermanentAiError(
        `Gemini returned ${values?.length ?? 0} embedding dimensions, expected ${this.dimensions}`,
      );
    }
    return values;
  }
}

export class GeminiLlmProvider implements LlmProvider {
  readonly id: string;

  constructor(
    private readonly client: GoogleGenAI,
    private readonly model: string,
  ) {
    this.id = model;
  }

  async generateJson(request: JsonGenerationRequest): Promise<string> {
    try {
      const res = await this.client.models.generateContent({
        model: this.model,
        contents: request.prompt,
        config: {
          systemInstruction: request.system,
          responseMimeType: 'application/json',
          responseJsonSchema: request.jsonSchema,
          temperature: pipelineConfig.llmTemperature,
          httpOptions: httpOptions(pipelineConfig.llmTimeoutMs),
        },
      });
      // An empty text (e.g. a safety block) is returned as-is and fails validation, which
      // triggers the single repair retry.
      return res.text ?? '';
    } catch (err) {
      translateError(err, 'analysis');
    }
  }
}
