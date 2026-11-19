import type { ErrorResponse } from '@screener/shared';
import { rateLimit, type Store } from 'express-rate-limit';
import type { Redis } from 'ioredis';
import { RedisStore, type RedisReply } from 'rate-limit-redis';
import type { RateLimiters } from '../app.js';
import { rateLimitConfig, type RateLimitName } from '../config/rate-limits.js';
import type { Logger } from '../lib/logger.js';

const MESSAGES: Record<RateLimitName, string> = {
  auth: 'Too many login attempts. Please try again later.',
  apply: 'Too many applications from this network. Please try again later.',
  status: 'Too many status lookups. Please try again later.',
};

/** Store factory per limiter (each needs its own key prefix). Undefined = in-memory store. */
export type StoreFactory = ((name: RateLimitName) => Store) | undefined;

export function redisStoreFactory(redis: Redis): StoreFactory {
  return (name) =>
    new RedisStore({
      prefix: `rl:${name}:`,
      sendCommand: (command: string, ...args: string[]) =>
        redis.call(command, ...args) as Promise<RedisReply>,
    });
}

export function createRateLimiters(opts: {
  storeFactory: StoreFactory;
  logger: Logger;
  /** Override limits (tests). */
  overrides?: Partial<Record<RateLimitName, { windowMs: number; limit: number }>>;
}): RateLimiters {
  const build = (name: RateLimitName) => {
    const { windowMs, limit } = opts.overrides?.[name] ?? rateLimitConfig[name];
    const store = opts.storeFactory?.(name);
    return rateLimit({
      windowMs,
      limit,
      standardHeaders: 'draft-8',
      legacyHeaders: false,
      ...(store ? { store } : {}),
      // Fail open if Redis is unavailable: availability over strict limiting. Logged below.
      passOnStoreError: true,
      handler: (req, res) => {
        opts.logger.warn({ limiter: name, ip: req.ip, path: req.path }, 'rate limit exceeded');
        const body: ErrorResponse = { error: { code: 'RATE_LIMITED', message: MESSAGES[name] } };
        res.status(429).json(body);
      },
    });
  };
  return { auth: build('auth'), apply: build('apply'), status: build('status') };
}
