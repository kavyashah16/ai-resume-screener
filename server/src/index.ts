import { createApp } from './app.js';
import { loadEnv } from './config/env.js';
import { createDb } from './db/client.js';
import { createPool } from './db/pool.js';
import { TokenService } from './lib/jwt.js';
import { createLogger } from './lib/logger.js';
import { createRedis } from './lib/redis.js';
import { registerGracefulShutdown } from './lib/shutdown.js';
import { createRateLimiters, redisStoreFactory } from './middleware/rate-limit.js';
import { BullResumeQueue } from './queue/resume-queue.js';
import { LocalDiskStorage } from './storage/local-disk-storage.js';

const env = loadEnv();
const logger = createLogger({
  level: env.LOG_LEVEL,
  pretty: (env.LOG_FORMAT ?? (env.NODE_ENV === 'development' ? 'pretty' : 'json')) === 'pretty',
  name: 'api',
});

const pool = createPool(env.DATABASE_URL);
const redis = createRedis(env.REDIS_URL);
redis.on('error', (err) => logger.warn({ err }, 'redis connection error'));

// Producer connection: fail fast (no offline queue) so an apply request returns 503 instead of
// hanging while Redis is down.
const queueConnection = createRedis(env.REDIS_URL, { enableOfflineQueue: false });
queueConnection.on('error', (err) => logger.warn({ err }, 'queue redis connection error'));
const resumeQueue = new BullResumeQueue(queueConnection);
await resumeQueue.waitUntilReady();

const app = createApp({
  logger,
  config: {
    clientOrigin: env.CLIENT_ORIGIN,
    cookieSecure: env.COOKIE_SECURE ?? env.NODE_ENV === 'production',
    trustProxy: env.TRUST_PROXY,
  },
  db: createDb(pool),
  tokens: new TokenService(env.JWT_SECRET, env.JWT_TTL_HOURS * 3600),
  storage: new LocalDiskStorage(env.UPLOAD_DIR),
  resumeQueue,
  healthChecks: {
    postgres: () => pool.query('select 1'),
    redis: () => redis.ping(),
  },
  rateLimiters: createRateLimiters({ storeFactory: redisStoreFactory(redis), logger }),
});

const server = app.listen(env.PORT, () => {
  logger.info({ port: env.PORT }, 'api listening');
});

registerGracefulShutdown(logger, [
  {
    name: 'http',
    close: () =>
      new Promise<void>((resolve, reject) => {
        server.close((err) => (err ? reject(err) : resolve()));
      }),
  },
  { name: 'queue', close: () => resumeQueue.close() },
  { name: 'postgres', close: () => pool.end() },
  { name: 'redis', close: () => Promise.all([redis.quit(), queueConnection.quit()]) },
]);
