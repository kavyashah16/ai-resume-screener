import { z } from 'zod';

const booleanString = z
  .enum(['true', 'false', '1', '0'])
  .transform((v) => v === 'true' || v === '1');

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),

  /** pretty needs the pino-pretty devDependency; production images always log JSON. */
  LOG_FORMAT: z.enum(['json', 'pretty']).optional(),

  PORT: z.coerce.number().int().positive().default(4000),
  CLIENT_ORIGIN: z.url().default('http://localhost:5173'),
  /** Number of reverse-proxy hops to trust for req.ip (needed for rate limiting behind nginx). */
  TRUST_PROXY: z.coerce.number().int().min(0).max(5).default(0),

  DATABASE_URL: z.url(),
  REDIS_URL: z.url(),

  // Auth
  JWT_SECRET: z.string().min(32, 'JWT_SECRET must be at least 32 characters'),
  JWT_TTL_HOURS: z.coerce
    .number()
    .int()
    .min(1)
    .max(24 * 30)
    .default(24 * 7),
  /** Secure cookie flag. Defaults to true in production. */
  COOKIE_SECURE: booleanString.optional(),

  /** Root directory for LocalDiskStorage. Must be shared by the API and the worker. */
  UPLOAD_DIR: z.string().min(1).default('./uploads'),

  WORKER_CONCURRENCY: z.coerce.number().int().min(1).max(50).default(2),

  /** "fake" = deterministic offline providers for local dev (refused in production). */
  AI_PROVIDER: z.enum(['gemini', 'fake']).default('gemini'),
  // Gemini. The API key is required by the worker when AI_PROVIDER=gemini (checked at startup).
  GEMINI_API_KEY: z.string().min(1).optional(),
  // Model ids per the Gemini docs (checked 2026-11-19).
  GEMINI_EMBEDDING_MODEL: z.string().min(1).default('gemini-embedding-2'),
  // Docs recommend 768, 1536 or 3072 (model default is 3072); valid range 128-3072.
  GEMINI_EMBEDDING_DIMENSIONS: z.coerce.number().int().min(128).max(3072).default(768),
  GEMINI_LLM_MODEL: z.string().min(1).default('gemini-3.8-flash'),
});

export type Env = z.infer<typeof envSchema>;

/** Parses and validates env vars. Throws with a readable list of problems. */
export function parseEnv(source: NodeJS.ProcessEnv): Env {
  // Treat empty strings (e.g. `GEMINI_API_KEY=` in .env) as unset.
  const cleaned = Object.fromEntries(Object.entries(source).filter(([, v]) => v !== ''));
  const result = envSchema.safeParse(cleaned);
  if (!result.success) {
    const problems = result.error.issues
      .map((issue) => `  - ${issue.path.join('.') || '(root)'}: ${issue.message}`)
      .join('\n');
    throw new Error(`Invalid environment variables:\n${problems}`);
  }
  return result.data;
}

/** Loads env for an entrypoint. Exits the process on invalid config (fail fast). */
export function loadEnv(): Env {
  try {
    return parseEnv(process.env);
  } catch (err) {
    console.error(err instanceof Error ? err.message : err);
    process.exit(1);
  }
}
