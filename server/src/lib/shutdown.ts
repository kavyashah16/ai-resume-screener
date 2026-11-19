import type { Logger } from './logger.js';

interface ShutdownStep {
  name: string;
  close: () => Promise<unknown>;
}

/**
 * Runs `steps` in order on SIGTERM/SIGINT, then exits.
 * A hard timeout guarantees the process exits even if a step hangs.
 */
export function registerGracefulShutdown(
  logger: Logger,
  steps: ShutdownStep[],
  timeoutMs = 15_000,
): void {
  let shuttingDown = false;

  const shutdown = async (signal: NodeJS.Signals) => {
    if (shuttingDown) return;
    shuttingDown = true;
    logger.info({ signal }, 'shutdown started');

    const killer = setTimeout(() => {
      logger.error({ timeoutMs }, 'shutdown timed out, forcing exit');
      process.exit(1);
    }, timeoutMs);
    killer.unref();

    let exitCode = 0;
    for (const step of steps) {
      try {
        await step.close();
        logger.info({ step: step.name }, 'closed');
      } catch (err) {
        exitCode = 1;
        logger.error({ err, step: step.name }, 'failed to close');
      }
    }
    logger.info('shutdown complete');
    process.exit(exitCode);
  };

  process.once('SIGTERM', (signal) => void shutdown(signal));
  process.once('SIGINT', (signal) => void shutdown(signal));
}
