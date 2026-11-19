import type { ProcessingStatus } from '@screener/shared';

const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' });
const dateTimeFormat = new Intl.DateTimeFormat(undefined, {
  dateStyle: 'medium',
  timeStyle: 'short',
});

export const formatDate = (iso: string) => dateFormat.format(new Date(iso));
export const formatDateTime = (iso: string) => dateTimeFormat.format(new Date(iso));

export function formatScore(score: number | null): string {
  return score === null ? '–' : score.toFixed(1).replace(/\.0$/, '');
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/** Applications still moving through the pipeline. */
export function isPending(status: ProcessingStatus): boolean {
  return status === 'queued' || status === 'processing';
}

/** Polling interval while anything is pending; false stops polling. */
export const POLL_INTERVAL_MS = 3000;
export function pollWhilePending(pending: boolean): number | false {
  return pending ? POLL_INTERVAL_MS : false;
}
