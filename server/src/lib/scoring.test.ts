import { describe, expect, it } from 'vitest';
import { scoringConfig } from '../config/scoring.js';
import { blendScores, cosineSimilarity, l2Normalize, normalizeSimilarity } from './scoring.js';

describe('cosineSimilarity', () => {
  it('is 1 for identical direction regardless of magnitude', () => {
    expect(cosineSimilarity([1, 2, 3], [2, 4, 6])).toBeCloseTo(1, 12);
  });

  it('is 0 for orthogonal and -1 for opposite vectors', () => {
    expect(cosineSimilarity([1, 0], [0, 1])).toBeCloseTo(0, 12);
    expect(cosineSimilarity([1, 2], [-1, -2])).toBeCloseTo(-1, 12);
  });

  it('matches a hand-computed value', () => {
    // (1*4 + 2*5 + 3*6) / (sqrt(14) * sqrt(77)) = 32 / 32.8329...
    expect(cosineSimilarity([1, 2, 3], [4, 5, 6])).toBeCloseTo(0.9746318461970762, 12);
  });

  it('never exceeds [-1, 1] due to floating-point drift', () => {
    const v = Array.from({ length: 768 }, (_, i) => Math.sin(i) * 1e-3);
    const c = cosineSimilarity(v, v);
    expect(c).toBeLessThanOrEqual(1);
    expect(c).toBeCloseTo(1, 12);
  });

  it('throws on length mismatch, empty or zero vectors', () => {
    expect(() => cosineSimilarity([1, 2], [1, 2, 3])).toThrow(/mismatch/);
    expect(() => cosineSimilarity([], [])).toThrow(/empty/);
    expect(() => cosineSimilarity([0, 0], [1, 1])).toThrow(/zero/);
  });
});

describe('l2Normalize', () => {
  it('produces a unit vector and preserves direction', () => {
    const n = l2Normalize([3, 4]);
    expect(n[0]).toBeCloseTo(0.6, 12);
    expect(n[1]).toBeCloseTo(0.8, 12);
    expect(Math.hypot(...n)).toBeCloseTo(1, 12);
  });

  it('rejects a zero vector', () => {
    expect(() => l2Normalize([0, 0, 0])).toThrow();
  });
});

describe('normalizeSimilarity', () => {
  const band = { floor: 0.5, ceiling: 0.9 };

  it('maps floor -> 0, ceiling -> 100, linear in between', () => {
    expect(normalizeSimilarity(0.5, band)).toBe(0);
    expect(normalizeSimilarity(0.9, band)).toBe(100);
    expect(normalizeSimilarity(0.7, band)).toBe(50);
    expect(normalizeSimilarity(0.6, band)).toBe(25);
  });

  it('clamps values outside the band', () => {
    expect(normalizeSimilarity(0.1, band)).toBe(0);
    expect(normalizeSimilarity(-1, band)).toBe(0);
    expect(normalizeSimilarity(0.99, band)).toBe(100);
  });

  it('rounds to one decimal place', () => {
    expect(normalizeSimilarity(0.61234, band)).toBe(28.1);
  });

  it('uses the configured band by default', () => {
    expect(normalizeSimilarity(scoringConfig.similarity.ceiling)).toBe(100);
  });

  it('rejects an inverted band', () => {
    expect(() => normalizeSimilarity(0.5, { floor: 0.9, ceiling: 0.5 })).toThrow();
  });
});

describe('blendScores', () => {
  it('defaults to 40% similarity / 60% LLM', () => {
    expect(scoringConfig.weights).toEqual({ similarity: 0.4, llm: 0.6 });
    expect(blendScores(50, 100)).toBe(80);
    expect(blendScores(100, 0)).toBe(40);
    expect(blendScores(0, 0)).toBe(0);
    expect(blendScores(100, 100)).toBe(100);
  });

  it('honours custom weights and rounds to one decimal', () => {
    expect(blendScores(33.33, 77, { similarity: 0.5, llm: 0.5 })).toBe(55.2);
  });

  it('rejects weights that do not sum to 1 and out-of-range scores', () => {
    expect(() => blendScores(50, 50, { similarity: 0.5, llm: 0.6 })).toThrow(/sum to 1/);
    expect(() => blendScores(101, 50)).toThrow(/0-100/);
    expect(() => blendScores(50, Number.NaN)).toThrow(/0-100/);
  });
});
