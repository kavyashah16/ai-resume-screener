import { createPool } from '../db/pool.js';
import { runMigrations } from '../db/migrate.js';

/** CLI: apply pending migrations. Only needs DATABASE_URL. */
const url = process.env.DATABASE_URL;
if (!url) {
  console.error('DATABASE_URL is required');
  process.exit(1);
}

const pool = createPool(url);
try {
  await runMigrations(pool);
  console.warn('migrations applied');
} catch (err) {
  console.error('migration failed', err);
  process.exitCode = 1;
} finally {
  await pool.end();
}
