import { Redis, type RedisOptions } from 'ioredis';

/**
 * BullMQ workers require `maxRetriesPerRequest: null`. API-side clients keep a small limit so
 * requests fail fast instead of hanging when Redis is down.
 */
export function createRedis(url: string, options: RedisOptions = {}): Redis {
  return new Redis(url, { maxRetriesPerRequest: 3, ...options });
}
