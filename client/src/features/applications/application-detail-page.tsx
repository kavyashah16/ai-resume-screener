import { REVIEW_STATUSES, type ApplicationDetailDto, type ReviewStatus } from '@screener/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Link, useParams } from 'react-router';
import { ProcessingBadge, RecommendationBadge, ReviewBadge } from '../../components/status-badges';
import {
  Alert,
  Badge,
  Button,
  Card,
  Field,
  LoadingBlock,
  PageHeader,
  ScoreBar,
  Select,
  Spinner,
  Textarea,
} from '../../components/ui';
import { applicationsApi, queryKeys } from '../../lib/api';
import { formatDateTime, formatScore, isPending, pollWhilePending } from '../../lib/format';
import { reviewLabels } from '../../lib/labels';

export function ApplicationDetailPage() {
  const { applicationId = '' } = useParams();
  const qc = useQueryClient();
  const detail = useQuery({
    queryKey: queryKeys.application(applicationId),
    queryFn: () => applicationsApi.get(applicationId),
    refetchInterval: (q) =>
      pollWhilePending(q.state.data ? isPending(q.state.data.processingStatus) : false),
  });

  const onUpdated = (updated: ApplicationDetailDto) => {
    qc.setQueryData(queryKeys.application(applicationId), updated);
    // Lists and counts for this job are now stale.
    void qc.invalidateQueries({ queryKey: queryKeys.job(updated.job.id) });
    void qc.invalidateQueries({ queryKey: queryKeys.jobs, exact: true });
  };
  const retry = useMutation({
    mutationFn: () => applicationsApi.retry(applicationId),
    onSuccess: onUpdated,
  });

  if (detail.isPending) return <LoadingBlock />;
  if (detail.isError)
    return <Alert title="Could not load application">{detail.error.message}</Alert>;
  const a = detail.data;

  return (
    <>
      <PageHeader
        title={a.candidateName}
        subtitle={
          <span className="flex flex-wrap items-center gap-2">
            <a href={`mailto:${a.candidateEmail}`} className="text-indigo-700 hover:underline">
              {a.candidateEmail}
            </a>
            <span>·</span>
            <span>
              Applied for{' '}
              <Link to={`/recruiter/jobs/${a.job.id}`} className="text-indigo-700 hover:underline">
                {a.job.title}
              </Link>
            </span>
            <span>·</span>
            <span>{formatDateTime(a.createdAt)}</span>
          </span>
        }
        actions={
          <a
            href={a.resumeUrl}
            className="inline-flex items-center rounded-md bg-white px-3 py-2 text-sm font-semibold text-slate-900 shadow-sm ring-1 ring-slate-300 ring-inset hover:bg-slate-50"
          >
            Download resume ({a.resumeOriginalName})
          </a>
        }
      />

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <ProcessingPanel
            application={a}
            onRetry={() => retry.mutate()}
            retrying={retry.isPending}
          />
          {retry.isError && <Alert>{retry.error.message}</Alert>}
          {a.processingStatus === 'scored' && <AnalysisPanels application={a} />}
        </div>

        <div className="space-y-6">
          <Card>
            <h2 className="font-semibold">Scores</h2>
            <p className="mt-3 text-4xl font-bold tabular-nums text-slate-900">
              {formatScore(a.finalScore)}
              <span className="ml-1 text-base font-normal text-slate-500">/ 100</span>
            </p>
            <p className="text-xs text-slate-500">Final score</p>
            <div className="mt-4 space-y-3">
              <ScoreBar label="Embedding similarity (40%)" value={a.similarityScore} />
              <ScoreBar label="AI analysis (60%)" value={a.llmScore} />
            </div>
          </Card>
          <ReviewCard
            key={`${a.reviewStatus}-${a.reviewedAt ?? ''}`}
            application={a}
            onSaved={onUpdated}
          />
        </div>
      </div>
    </>
  );
}

function ProcessingPanel({
  application: a,
  onRetry,
  retrying,
}: {
  application: ApplicationDetailDto;
  onRetry: () => void;
  retrying: boolean;
}) {
  if (a.processingStatus === 'scored') return null;
  if (a.processingStatus === 'failed') {
    return (
      <Card className="border-red-200">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="flex items-center gap-2 font-semibold text-red-700">
              Processing failed <ProcessingBadge status="failed" />
            </h2>
            <p className="mt-2 text-sm text-slate-700">{a.processingError ?? 'Unknown error'}</p>
            <p className="mt-2 text-xs text-slate-500">
              You can still download and review the resume manually.
            </p>
          </div>
          <Button onClick={onRetry} loading={retrying}>
            Retry processing
          </Button>
        </div>
      </Card>
    );
  }
  return (
    <Card>
      <div className="flex items-center gap-3">
        <Spinner />
        <div>
          <h2 className="font-semibold">
            {a.processingStatus === 'queued' ? 'Waiting in the queue' : 'Analyzing the resume'}
          </h2>
          <p className="text-sm text-slate-600">This page updates automatically.</p>
        </div>
      </div>
    </Card>
  );
}

function AnalysisPanels({ application: a }: { application: ApplicationDetailDto }) {
  return (
    <>
      <Card className="border-amber-200 bg-amber-50/30">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-semibold">AI decision reason</h2>
          <div className="flex items-center gap-2">
            <Badge tone="amber">AI suggestion</Badge>
            <RecommendationBadge recommendation={a.aiRecommendation} />
          </div>
        </div>
        <p className="mt-3 leading-relaxed text-slate-800">{a.aiDecisionReason}</p>
        <p className="mt-3 text-xs text-slate-500">
          Generated by AI from the job posting and resume text. It can be wrong; the final decision
          is yours and is never changed automatically.
        </p>
      </Card>

      <div className="grid gap-6 md:grid-cols-2">
        <ListCard title="Strengths" items={a.strengths} marker="+" tone="text-emerald-700" />
        <ListCard title="Weaknesses" items={a.weaknesses} marker="–" tone="text-red-700" />
      </div>

      <Card>
        <h2 className="flex items-center gap-2 font-semibold">
          Suggested interview questions <Badge tone="amber">AI suggestion</Badge>
        </h2>
        <ol className="mt-3 list-decimal space-y-2 pl-5 text-slate-800">
          {a.interviewQuestions.map((q) => (
            <li key={q}>{q}</li>
          ))}
        </ol>
      </Card>
    </>
  );
}

function ListCard({
  title,
  items,
  marker,
  tone,
}: {
  title: string;
  items: string[];
  marker: string;
  tone: string;
}) {
  return (
    <Card>
      <h2 className="font-semibold">{title}</h2>
      <ul className="mt-3 space-y-2 text-sm text-slate-800">
        {items.map((item) => (
          <li key={item} className="flex gap-2">
            <span className={`font-bold ${tone}`} aria-hidden>
              {marker}
            </span>
            {item}
          </li>
        ))}
      </ul>
    </Card>
  );
}

function ReviewCard({
  application: a,
  onSaved,
}: {
  application: ApplicationDetailDto;
  onSaved: (updated: ApplicationDetailDto) => void;
}) {
  const [status, setStatus] = useState<ReviewStatus>(a.reviewStatus);
  const [note, setNote] = useState(a.reviewNote ?? '');
  const save = useMutation({
    mutationFn: () =>
      applicationsApi.review(a.id, { reviewStatus: status, reviewNote: note.trim() || null }),
    onSuccess: onSaved,
  });
  const dirty = status !== a.reviewStatus || note.trim() !== (a.reviewNote ?? '');

  return (
    <Card>
      <h2 className="flex items-center justify-between font-semibold">
        Your decision <ReviewBadge status={a.reviewStatus} />
      </h2>
      <form
        className="mt-4 space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          save.mutate();
        }}
      >
        <Field id="review-status" label="Review status">
          <Select
            id="review-status"
            value={status}
            onChange={(e) => setStatus(e.target.value as ReviewStatus)}
          >
            {REVIEW_STATUSES.map((s) => (
              <option key={s} value={s}>
                {reviewLabels[s].label}
              </option>
            ))}
          </Select>
        </Field>
        <Field id="review-note" label="Note (private to recruiters)">
          <Textarea
            id="review-note"
            rows={4}
            maxLength={2000}
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
        </Field>
        {save.isError && <Alert>{save.error.message}</Alert>}
        <Button type="submit" loading={save.isPending} disabled={!dirty}>
          Save decision
        </Button>
        {a.reviewedAt && (
          <p className="text-xs text-slate-500">Last updated {formatDateTime(a.reviewedAt)}</p>
        )}
      </form>
    </Card>
  );
}
