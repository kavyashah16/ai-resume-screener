import { z } from 'zod';
import type { Logger } from '../lib/logger.js';
import { analysisJsonSchema, llmAnalysisSchema, type LlmAnalysis } from './analysis-schema.js';
import {
  ANALYSIS_SYSTEM_PROMPT,
  buildAnalysisPrompt,
  buildRepairPrompt,
  type AnalysisPromptInput,
} from './prompts.js';
import { PermanentAiError, type LlmProvider } from './types.js';

type ParseResult = { ok: true; value: LlmAnalysis } | { ok: false; error: string };

/** Parses and validates raw LLM output against the analysis contract. */
export function parseAnalysis(raw: string): ParseResult {
  let json: unknown;
  try {
    // Some models wrap JSON in a markdown fence even in JSON mode; tolerate that.
    json = JSON.parse(raw.trim().replace(/^```(?:json)?\s*|\s*```$/g, ''));
  } catch {
    return { ok: false, error: 'Response is not valid JSON' };
  }
  const result = llmAnalysisSchema.safeParse(json);
  return result.success
    ? { ok: true, value: result.data }
    : { ok: false, error: z.prettifyError(result.error) };
}

/**
 * Runs the LLM analysis. If the response fails validation, retries once with the validation
 * error appended; a second failure is permanent (the job fails without further retries).
 * Transport errors (timeouts, 429, 5xx) propagate unchanged so BullMQ can retry the job.
 */
export async function analyzeCandidate(
  llm: LlmProvider,
  input: AnalysisPromptInput,
  logger: Logger,
): Promise<LlmAnalysis> {
  const prompt = buildAnalysisPrompt(input);
  const request = { system: ANALYSIS_SYSTEM_PROMPT, jsonSchema: analysisJsonSchema };

  const first = await llm.generateJson({ ...request, prompt });
  const firstResult = parseAnalysis(first);
  if (firstResult.ok) return firstResult.value;

  logger.warn({ validationError: firstResult.error }, 'llm response failed validation, retrying');
  const second = await llm.generateJson({
    ...request,
    prompt: buildRepairPrompt(prompt, first, firstResult.error),
  });
  const secondResult = parseAnalysis(second);
  if (secondResult.ok) return secondResult.value;

  logger.error({ validationError: secondResult.error }, 'llm response failed validation twice');
  throw new PermanentAiError(
    `AI analysis returned invalid output twice: ${secondResult.error.split('\n')[0] ?? ''}`,
  );
}
