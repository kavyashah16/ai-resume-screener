import type { Env } from '../config/env.js';
import { FakeEmbeddingProvider, FakeLlmProvider } from './fake.js';
import { createGeminiClient, GeminiEmbeddingProvider, GeminiLlmProvider } from './gemini.js';
import type { EmbeddingProvider, LlmProvider } from './types.js';

export interface AiProviders {
  embeddings: EmbeddingProvider;
  llm: LlmProvider;
}

/** Builds the configured AI providers. Throws a readable error on missing configuration. */
export function createAiProviders(env: Env): AiProviders {
  if (env.AI_PROVIDER === 'fake') {
    if (env.NODE_ENV === 'production') {
      throw new Error('AI_PROVIDER=fake is not allowed when NODE_ENV=production');
    }
    return {
      embeddings: new FakeEmbeddingProvider(env.GEMINI_EMBEDDING_DIMENSIONS),
      llm: new FakeLlmProvider(),
    };
  }

  if (!env.GEMINI_API_KEY) {
    throw new Error(
      'GEMINI_API_KEY is required when AI_PROVIDER=gemini (set AI_PROVIDER=fake for offline dev)',
    );
  }
  const client = createGeminiClient(env.GEMINI_API_KEY);
  return {
    embeddings: new GeminiEmbeddingProvider(
      client,
      env.GEMINI_EMBEDDING_MODEL,
      env.GEMINI_EMBEDDING_DIMENSIONS,
    ),
    llm: new GeminiLlmProvider(client, env.GEMINI_LLM_MODEL),
  };
}
