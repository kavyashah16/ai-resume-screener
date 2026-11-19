/** Per-client-IP limits. Tune here. */
export const rateLimitConfig = {
  /** Login + register combined. Slows down credential stuffing. */
  auth: { windowMs: 15 * 60_000, limit: 20 },
  /** Public apply endpoint. */
  apply: { windowMs: 60 * 60_000, limit: 10 },
  /** Candidate status lookup. Low enough to make guessing ID+email pairs impractical. */
  status: { windowMs: 15 * 60_000, limit: 30 },
} as const;

export type RateLimitName = keyof typeof rateLimitConfig;
