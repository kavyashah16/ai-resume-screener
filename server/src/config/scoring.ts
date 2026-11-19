/**
 * All scoring constants live here. Tune these, not the code that uses them.
 */
export const scoringConfig = {
  /**
   * Raw cosine similarity between resume and job embeddings rarely spans the full [-1, 1] range;
   * in practice related documents cluster in a narrow band. Values at or below `floor` map to 0,
   * at or above `ceiling` map to 100, linear in between. Calibrate against real data: embed a
   * few strong and weak resumes for one job and set floor/ceiling around their cosines.
   */
  similarity: {
    floor: 0.5,
    ceiling: 0.9,
  },
  /** final_score = similarity * weights.similarity + llm * weights.llm. Must sum to 1. */
  weights: {
    similarity: 0.4,
    llm: 0.6,
  },
} as const;

export interface ScoreWeights {
  similarity: number;
  llm: number;
}
