import type { HealthResponse } from '@screener/shared';
import { withTimeout } from '../lib/with-timeout.js';

export type HealthCheck = () => Promise<unknown>;
export type HealthChecks = Record<string, HealthCheck>;

const CHECK_TIMEOUT_MS = 2_000;

export async function runHealthChecks(checks: HealthChecks): Promise<HealthResponse> {
  const entries = await Promise.all(
    Object.entries(checks).map(async ([name, check]) => {
      try {
        await withTimeout(check(), CHECK_TIMEOUT_MS, `health check ${name}`);
        return [name, 'ok'] as const;
      } catch {
        return [name, 'error'] as const;
      }
    }),
  );
  const allOk = entries.every(([, status]) => status === 'ok');
  return {
    status: allOk ? 'ok' : 'degraded',
    checks: Object.fromEntries(entries),
    uptimeSeconds: Math.round(process.uptime()),
  };
}
