import type {
  AiRecommendation,
  CandidateProcessingState,
  CandidateStatus,
  JobStatus,
  ProcessingStatus,
  ReviewStatus,
} from '@screener/shared';

export type Tone = 'gray' | 'blue' | 'green' | 'amber' | 'red' | 'violet';

interface Label {
  label: string;
  tone: Tone;
}

export const processingLabels: Record<ProcessingStatus, Label> = {
  queued: { label: 'Queued', tone: 'gray' },
  processing: { label: 'Processing', tone: 'blue' },
  scored: { label: 'Scored', tone: 'green' },
  failed: { label: 'Failed', tone: 'red' },
};

export const reviewLabels: Record<ReviewStatus, Label> = {
  new: { label: 'New', tone: 'gray' },
  shortlisted: { label: 'Shortlisted', tone: 'green' },
  interview: { label: 'Interview', tone: 'violet' },
  hired: { label: 'Hired', tone: 'blue' },
  rejected: { label: 'Rejected', tone: 'red' },
};

export const recommendationLabels: Record<AiRecommendation, Label> = {
  shortlist: { label: 'Shortlist', tone: 'green' },
  review: { label: 'Review', tone: 'amber' },
  reject: { label: 'Reject', tone: 'red' },
};

export const jobStatusLabels: Record<JobStatus, Label> = {
  open: { label: 'Open', tone: 'green' },
  closed: { label: 'Closed', tone: 'gray' },
};

export const candidateStatusLabels: Record<CandidateStatus, Label & { description: string }> = {
  received: {
    label: 'Received',
    tone: 'gray',
    description: 'We have your application and will review it soon.',
  },
  under_review: {
    label: 'Under review',
    tone: 'blue',
    description: 'The hiring team is reviewing your application.',
  },
  shortlisted: {
    label: 'Shortlisted',
    tone: 'green',
    description: 'Good news: you have been shortlisted. The team may contact you.',
  },
  interview: {
    label: 'Interview',
    tone: 'violet',
    description: 'You have moved to the interview stage. Watch your email for details.',
  },
  not_selected: {
    label: 'Not selected',
    tone: 'red',
    description: 'Thank you for applying. The team has decided not to move forward this time.',
  },
};

export const candidateProcessingLabels: Record<CandidateProcessingState, string> = {
  received: 'Application received',
  processing: 'Being processed',
  processed: 'Processed',
};
