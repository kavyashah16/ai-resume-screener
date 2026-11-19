import pg from 'pg';

/** One Postgres pool per process. Drizzle wraps this in Phase 1. */
export function createPool(connectionString: string): pg.Pool {
  return new pg.Pool({ connectionString, max: 10, idleTimeoutMillis: 30_000 });
}
