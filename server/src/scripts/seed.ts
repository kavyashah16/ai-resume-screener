import { createDb } from '../db/client.js';
import { createPool } from '../db/pool.js';
import { hashPassword } from '../lib/password.js';
import { createJobsRepo } from '../repositories/jobs-repo.js';
import { createUsersRepo } from '../repositories/users-repo.js';

/**
 * Seeds a demo recruiter and sample jobs. Idempotent: does nothing if the demo user exists.
 * Env: DATABASE_URL (required), SEED_EMAIL, SEED_PASSWORD.
 */
const url = process.env.DATABASE_URL;
if (!url) {
  console.error('DATABASE_URL is required');
  process.exit(1);
}
const email = (process.env.SEED_EMAIL ?? 'demo@example.com').toLowerCase();
const password = process.env.SEED_PASSWORD ?? 'demo-password-123';

const SAMPLE_JOBS = [
  {
    title: 'Senior Backend Engineer (Node.js)',
    description:
      'Join our platform team to design, build and operate the TypeScript services behind our payments product. You will own services end to end, from schema design to on-call.',
    requirements: [
      '5+ years building backend services with Node.js and TypeScript',
      'PostgreSQL schema design and query tuning',
      'Running services on Kubernetes in production',
      'Message queues (Redis/BullMQ, Kafka or similar)',
      'Mentoring other engineers',
    ].join('\n'),
  },
  {
    title: 'Frontend Engineer (React)',
    description:
      'Build accessible, fast interfaces for recruiters and candidates. You will work closely with design and own features from prototype to production.',
    requirements: [
      '3+ years with React and TypeScript',
      'Accessibility (WCAG) best practices',
      'Data fetching and caching (TanStack Query or similar)',
      'CSS architecture with Tailwind or CSS modules',
      'Writing component and end-to-end tests',
    ].join('\n'),
  },
  {
    title: 'Data Engineer',
    description:
      'Own the pipelines that move product data into our warehouse and make it reliable for analytics and machine learning.',
    requirements: [
      'Advanced SQL',
      'Python for data pipelines',
      'Orchestration with Airflow or Dagster',
      'Data modelling for a cloud warehouse (BigQuery, Snowflake or Redshift)',
      'Data quality monitoring',
    ].join('\n'),
  },
  {
    title: 'Product Designer',
    description:
      'Shape the end-to-end experience of our hiring tools, from research to polished UI. This role is currently closed.',
    requirements: [
      'Portfolio of shipped product work',
      'Figma, including design systems',
      'User research and usability testing',
      'Interaction design for data-heavy interfaces',
    ].join('\n'),
    status: 'closed' as const,
  },
];

const pool = createPool(url);
try {
  const db = createDb(pool);
  const users = createUsersRepo(db);
  if (await users.findByEmail(email)) {
    console.warn(`seed: ${email} already exists, nothing to do`);
  } else {
    const user = await users.insert({
      email,
      name: 'Demo Recruiter',
      passwordHash: await hashPassword(password),
    });
    const jobs = createJobsRepo(db);
    for (const job of SAMPLE_JOBS) {
      await jobs.insert({ recruiterId: user.id, status: 'open', ...job });
    }
    console.warn(`seed: created ${email} (password: ${password}) with ${SAMPLE_JOBS.length} jobs`);
  }
} catch (err) {
  console.error('seed failed', err);
  process.exitCode = 1;
} finally {
  await pool.end();
}
