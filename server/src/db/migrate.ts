import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import type pg from 'pg';
import { createDb } from './client.js';

/**
 * Migrations folder. In dev this file lives in src/db; in the production bundle it lives in
 * dist/. MIGRATIONS_DIR overrides both.
 */
export function migrationsFolder(): string {
  if (process.env.MIGRATIONS_DIR) return process.env.MIGRATIONS_DIR;
  const here = path.dirname(fileURLToPath(import.meta.url));
  return path.basename(here) === 'db'
    ? path.resolve(here, '../../drizzle')
    : path.resolve(here, '../drizzle');
}

export async function runMigrations(pool: pg.Pool): Promise<void> {
  await migrate(createDb(pool), { migrationsFolder: migrationsFolder() });
}
