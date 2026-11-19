import { scoringConfig, type ScoreWeights } from '../config/scoring.js';

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

/** Scales a vector to unit length. Throws on a zero or non-finite vector. */
export function l2Normalize(vector: readonly number[]): number[] {
  let sumSquares = 0;
  for (const v of vector) sumSquares += v * v;
  const norm = Math.sqrt(sumSquares);
  if (!Number.isFinite(norm) || norm === 0) throw new Error('Cannot normalize a zero vector');
  return vector.map((v) => v / norm);
}

/** Cosine similarity in [-1, 1]. Works on non-normalized input. */
export function cosineSimilarity(a: readonly number[], b: readonly number[]): number {
  if (a.length !== b.length) {
    throw new Error(`Vector length mismatch: ${a.length} vs ${b.length}`);
  }
  if (a.length === 0) throw new Error('Cannot compare empty vectors');
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i += 1) {
    const x = a[i] ?? 0;
    const y = b[i] ?? 0;
    dot += x * y;
    normA += x * x;
    normB += y * y;
  }
  if (normA === 0 || normB === 0) throw new Error('Cannot compare a zero vector');
  // Clamp to absorb floating-point drift (e.g. 1.0000000002).
  return Math.max(-1, Math.min(1, dot / Math.sqrt(normA * normB)));
}

/** Maps a raw cosine to 0-100 using the tunable floor/ceiling band. One decimal place. */
export function normalizeSimilarity(
  cosine: number,
  band: { floor: number; ceiling: number } = scoringConfig.similarity,
): number {
  if (band.ceiling <= band.floor) throw new Error('similarity ceiling must be above floor');
  const scaled = ((cosine - band.floor) / (band.ceiling - band.floor)) * 100;
  return round1(Math.max(0, Math.min(100, scaled)));
}

/** final_score = weighted blend of similarity (0-100) and LLM (0-100). One decimal place. */
export function blendScores(
  similarityScore: number,
  llmScore: number,
  weights: ScoreWeights = scoringConfig.weights,
): number {
  const total = weights.similarity + weights.llm;
  if (Math.abs(total - 1) > 1e-9) throw new Error(`Score weights must sum to 1 (got ${total})`);
  for (const [name, value] of [
    ['similarityScore', similarityScore],
    ['llmScore', llmScore],
  ] as const) {
    if (!Number.isFinite(value) || value < 0 || value > 100) {
      throw new Error(`${name} must be within 0-100 (got ${value})`);
    }
  }
  return round1(similarityScore * weights.similarity + llmScore * weights.llm);
}
