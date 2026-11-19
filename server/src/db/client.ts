import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import type pg from 'pg';
import * as schema from './schema.js';

export type Db = NodePgDatabase<typeof schema>;

export function createDb(pool: pg.Pool): Db {
  return drizzle(pool, { schema });
}

/** True if `err` is a Postgres unique violation (optionally on a specific constraint). */
export function isUniqueViolation(err: unknown, constraint?: string): boolean {
  // drizzle wraps driver errors; the pg error is on `cause`.
  const candidates = [err, (err as { cause?: unknown } | null)?.cause];
  return candidates.some(
    (e) =>
      typeof e === 'object' &&
      e !== null &&
      (e as { code?: unknown }).code === schema.PG_UNIQUE_VIOLATION &&
      (constraint === undefined || (e as { constraint?: unknown }).constraint === constraint),
  );
}
