import { AI_RECOMMENDATIONS } from '@screener/shared';
import { z } from 'zod';

const shortItem = z.string().trim().min(1).max(300);

/**
 * The LLM analysis contract. Zod is the source of truth for validation; `analysisJsonSchema`
 * below is the same contract expressed as JSON Schema for Gemini's structured output
 * (`responseJsonSchema`). A unit test keeps the two in sync.
 */
export const llmAnalysisSchema = z.object({
  llm_score: z.number().int().min(0).max(100),
  recommendation: z.enum(AI_RECOMMENDATIONS),
  // "2-4 sentences" is enforced by the prompt; Zod bounds the length so a one-word or
  // essay-length reason is rejected without brittle sentence counting.
  decision_reason: z.string().trim().min(40).max(1500),
  strengths: z.array(shortItem).min(3).max(5),
  weaknesses: z.array(shortItem).min(3).max(5),
  interview_questions: z.array(z.string().trim().min(1).max(500)).min(4).max(6),
});

export type LlmAnalysis = z.infer<typeof llmAnalysisSchema>;

/** Kept deliberately to the JSON Schema subset Gemini documents (no $schema, no $ref). */
export const analysisJsonSchema = {
  type: 'object',
  properties: {
    llm_score: {
      type: 'integer',
      minimum: 0,
      maximum: 100,
      description: 'Overall fit of the candidate for this job, 0-100.',
    },
    recommendation: {
      type: 'string',
      enum: [...AI_RECOMMENDATIONS],
      description: 'shortlist, reject, or review when the evidence is mixed or unclear.',
    },
    decision_reason: {
      type: 'string',
      description:
        '2-4 sentences explaining the recommendation, citing specific job requirements the resume does or does not meet.',
    },
    strengths: {
      type: 'array',
      items: { type: 'string' },
      minItems: 3,
      maxItems: 5,
      description: '3-5 short strengths relevant to the job.',
    },
    weaknesses: {
      type: 'array',
      items: { type: 'string' },
      minItems: 3,
      maxItems: 5,
      description: '3-5 short gaps or weaknesses relative to the job.',
    },
    interview_questions: {
      type: 'array',
      items: { type: 'string' },
      minItems: 4,
      maxItems: 6,
      description: '4-6 interview questions tailored to this candidate and job.',
    },
  },
  required: [
    'llm_score',
    'recommendation',
    'decision_reason',
    'strengths',
    'weaknesses',
    'interview_questions',
  ],
} as const satisfies Record<string, unknown>;
