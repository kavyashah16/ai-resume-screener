import type { AiRecommendation, JobStatus, ProcessingStatus, ReviewStatus } from '@screener/shared';
import {
  jobStatusLabels,
  processingLabels,
  recommendationLabels,
  reviewLabels,
} from '../lib/labels';
import { Badge, Spinner } from './ui';

export function ProcessingBadge({ status }: { status: ProcessingStatus }) {
  const { label, tone } = processingLabels[status];
  return (
    <Badge tone={tone}>
      {status === 'processing' && <Spinner small />}
      {label}
    </Badge>
  );
}

export function ReviewBadge({ status }: { status: ReviewStatus }) {
  const { label, tone } = reviewLabels[status];
  return <Badge tone={tone}>{label}</Badge>;
}

export function JobStatusBadge({ status }: { status: JobStatus }) {
  const { label, tone } = jobStatusLabels[status];
  return <Badge tone={tone}>{label}</Badge>;
}

/** Always labelled as an AI suggestion so it is not mistaken for a decision. */
export function RecommendationBadge({
  recommendation,
}: {
  recommendation: AiRecommendation | null;
}) {
  if (!recommendation) return <span className="text-slate-400">–</span>;
  const { label, tone } = recommendationLabels[recommendation];
  return (
    <Badge tone={tone}>
      <span className="font-normal opacity-75">AI suggests:</span> {label}
    </Badge>
  );
}
