/** Worker pipeline limits and AI call settings. */
export const pipelineConfig = {
  /** Below this many non-whitespace characters, the resume is treated as having no text. */
  minResumeChars: 100,
  /** Resume text sent to the LLM is truncated to this length (~7.5k tokens). */
  maxResumeCharsForLlm: 30_000,
  /** Job text sent to the LLM is truncated to this length. */
  maxJobCharsForLlm: 20_000,
  /**
   * Embedding input is truncated to stay under the model's input token limit.
   * Docs: gemini-embedding-2 = 8,192 tokens, gemini-embedding-001 = 2,048 tokens.
   * ~3 chars/token is a conservative estimate for English prose.
   */
  embeddingMaxChars(model: string): number {
    return model.includes('embedding-001') ? 6_000 : 24_000;
  },
  /** Per-request timeouts (ms). The SDK retries 408/429/5xx with backoff within this budget. */
  embeddingTimeoutMs: 30_000,
  llmTimeoutMs: 120_000,
  /** SDK-level retries (seconds for delays). BullMQ retries the whole job on top of this. */
  sdkRetry: { attempts: 4, initialDelay: 2, maxDelay: 30 },
  llmTemperature: 0.2,
  /** processing_error is shown to recruiters; keep it short. */
  maxErrorLength: 300,
} as const;
