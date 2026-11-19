/** Which side of the comparison a text is. Lets providers use asymmetric embedding tasks. */
export type EmbeddingRole = 'job' | 'resume';

export interface EmbeddingProvider {
  /** Stable identifier of model + dimensions, for logs. */
  readonly id: string;
  readonly dimensions: number;
  embed(text: string, role: EmbeddingRole): Promise<number[]>;
}

export interface JsonGenerationRequest {
  system: string;
  prompt: string;
  /** JSON Schema the response must follow (enforced by the provider where supported). */
  jsonSchema: Record<string, unknown>;
}

export interface LlmProvider {
  readonly id: string;
  /** Returns the raw response text, expected to be JSON. Validation happens in the caller. */
  generateJson(request: JsonGenerationRequest): Promise<string>;
}

/**
 * An AI failure that retrying will not fix (bad API key, unknown model, invalid request,
 * output that keeps failing validation). The worker fails the job immediately.
 */
export class PermanentAiError extends Error {
  constructor(message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.name = 'PermanentAiError';
  }
}
