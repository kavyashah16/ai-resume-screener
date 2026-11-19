import { l2Normalize } from '../lib/scoring.js';
import type { LlmAnalysis } from './analysis-schema.js';
import { JOB_TAG, RESUME_TAG } from './prompts.js';
import type {
  EmbeddingProvider,
  EmbeddingRole,
  JsonGenerationRequest,
  LlmProvider,
} from './types.js';

/**
 * Deterministic, offline stand-ins for Gemini. For local development and demos without an API
 * key (AI_PROVIDER=fake). They are NOT a real assessment and are refused in production.
 */

const STOPWORDS = new Set(
  'a an and are as at be by for from has have in is it its of on or our the to with you your we will years year experience strong good ability plus etc using use'.split(
    ' ',
  ),
);

function tokenize(text: string): string[] {
  return (text.toLowerCase().match(/[a-z][a-z0-9+#.]*[a-z0-9+#]|[a-z]/g) ?? []).filter(
    (w) => w.length > 1 && !STOPWORDS.has(w),
  );
}

function hash(word: string): number {
  let h = 2166136261;
  for (let i = 0; i < word.length; i += 1) {
    h ^= word.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export class FakeEmbeddingProvider implements EmbeddingProvider {
  readonly id: string;

  constructor(readonly dimensions: number) {
    this.id = `fake@${dimensions}`;
  }

  embed(text: string, _role: EmbeddingRole): Promise<number[]> {
    // Bag-of-words hashed into buckets.
    const bow: number[] = Array.from({ length: this.dimensions }, () => 0);
    for (const word of tokenize(text)) {
      const h = hash(word);
      bow[h % this.dimensions] = (bow[h % this.dimensions] ?? 0) + (h & 1 ? 1 : -1);
    }
    if (!bow.some((v) => v !== 0)) bow[0] = 1;
    // Mix in a shared component so cosines land in the band real embedding models produce
    // (roughly 0.6-1.0 for same-domain text) and the configured normalization behaves sensibly.
    const shared = Array.from({ length: this.dimensions }, (_, i) => Math.cos(i));
    const a = l2Normalize(shared);
    const b = l2Normalize(bow);
    return Promise.resolve(l2Normalize(a.map((v, i) => 0.8 * v + 0.6 * (b[i] ?? 0))));
  }
}

function extractTag(prompt: string, tag: string): string {
  const match = new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`).exec(prompt);
  return match?.[1] ?? '';
}

/** Requirement items = lines / bullet points / comma-separated entries of the requirements. */
function requirementItems(jobText: string): string[] {
  const requirements = jobText.split(/Requirements:\s*/i)[1] ?? jobText;
  return (
    requirements
      .split(/\n|;|,(?![^(]*\))/)
      // Strip bullets ("-", "*", "•") and list numbers ("1.", "2)"), not leading digits like "5+".
      .map((s) => s.replace(/^\s*(?:[-*•]|\d+[.)])\s+/, '').trim())
      .filter((s) => tokenize(s).length > 0)
      .slice(0, 12)
  );
}

function pad(items: string[], fillers: string[], min: number, max: number): string[] {
  const out = [...items];
  for (const f of fillers) {
    if (out.length >= min) break;
    out.push(f);
  }
  return out.slice(0, max);
}

export class FakeLlmProvider implements LlmProvider {
  readonly id = 'fake-llm';

  generateJson(request: JsonGenerationRequest): Promise<string> {
    const job = extractTag(request.prompt, JOB_TAG);
    const resumeWords = new Set(tokenize(extractTag(request.prompt, RESUME_TAG)));
    const items = requirementItems(job);

    const met: string[] = [];
    const missing: string[] = [];
    for (const item of items) {
      const words = tokenize(item);
      const hits = words.filter((w) => resumeWords.has(w)).length;
      (hits / words.length >= 0.5 ? met : missing).push(item);
    }

    const total = Math.max(items.length, 1);
    const score = Math.round((met.length / total) * 100);
    const recommendation = score >= 70 ? 'shortlist' : score < 40 ? 'reject' : 'review';
    const short = (s: string) => (s.length > 80 ? `${s.slice(0, 77)}...` : s);

    const analysis: LlmAnalysis = {
      llm_score: score,
      recommendation,
      decision_reason:
        `Meets ${met.length} of ${items.length} listed requirements` +
        (met.length ? ` (${met.slice(0, 3).map(short).join('; ')})` : '') +
        '.' +
        (missing.length
          ? ` The resume shows no clear evidence of: ${missing.slice(0, 3).map(short).join('; ')}.`
          : ' No listed requirement is clearly missing.') +
        ' This is a deterministic keyword match from the fake AI provider, not a model assessment.',
      strengths: pad(
        met.map((m) => `Matches requirement: ${short(m)}`),
        ['Resume text was readable', 'Relevant experience is described', 'Profile is complete'],
        3,
        5,
      ),
      weaknesses: pad(
        missing.map((m) => `No evidence of: ${short(m)}`),
        [
          'Impact of past work is not quantified',
          'Depth of experience needs verification',
          'Keyword match only (fake provider)',
        ],
        3,
        5,
      ),
      interview_questions: pad(
        [
          ...missing.slice(0, 3).map((m) => `Can you describe any experience with ${short(m)}?`),
          ...met.slice(0, 2).map((m) => `Walk me through a project where you used ${short(m)}.`),
        ],
        [
          'What was the most complex system you have worked on, and what was your role?',
          'Tell me about a production incident you helped resolve.',
          'Why are you interested in this role?',
          'How do you approach learning a new technology quickly?',
        ],
        4,
        6,
      ),
    };
    return Promise.resolve(JSON.stringify(analysis));
  }
}
