import { loadEnv } from 'vite';
import { defineConfig } from 'vitest/config';

export default defineConfig(({ mode }) => {
  // Make server/.env (DATABASE_URL, TEST_DATABASE_URL) visible to the global setup.
  Object.assign(process.env, { ...loadEnv(mode, process.cwd(), ''), ...process.env });

  return {
    test: {
      environment: 'node',
      include: ['test/**/*.test.ts', 'src/**/*.test.ts'],
      globalSetup: ['./test/global-setup.ts'],
      // Integration tests share one database and truncate between tests.
      fileParallelism: false,
      testTimeout: 15_000,
      hookTimeout: 30_000,
    },
  };
});
