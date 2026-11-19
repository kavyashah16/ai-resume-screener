import {
  AI_RECOMMENDATIONS,
  REVIEW_STATUSES,
  type AiRecommendation,
  type ApplicationListItemDto,
  type ListApplicationsQuery,
  type ReviewStatus,
} from '@screener/shared';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Link, useParams, useSearchParams } from 'react-router';
import {
  JobStatusBadge,
  ProcessingBadge,
  RecommendationBadge,
  ReviewBadge,
} from '../../components/status-badges';
import {
  Alert,
  Button,
  EmptyState,
  LinkButton,
  LoadingBlock,
  PageHeader,
  Select,
} from '../../components/ui';
import { applicationsApi, jobsApi, queryKeys } from '../../lib/api';
import { formatDate, formatScore, pollWhilePending } from '../../lib/format';
import { recommendationLabels, reviewLabels } from '../../lib/labels';

const PAGE_SIZE = 25;

function readFilters(params: URLSearchParams): ListApplicationsQuery {
  const review = params.get('reviewStatus');
  const rec = params.get('aiRecommendation');
  const page = Number(params.get('page') ?? '1');
  return {
    page: Number.isInteger(page) && page > 0 ? page : 1,
    pageSize: PAGE_SIZE,
    reviewStatus: REVIEW_STATUSES.includes(review as ReviewStatus)
      ? (review as ReviewStatus)
      : undefined,
    aiRecommendation: AI_RECOMMENDATIONS.includes(rec as AiRecommendation)
      ? (rec as AiRecommendation)
      : undefined,
  };
}

export function ApplicantsPage() {
  const { jobId = '' } = useParams();
  const [params, setParams] = useSearchParams();
  const filters = readFilters(params);

  const job = useQuery({ queryKey: queryKeys.job(jobId), queryFn: () => jobsApi.get(jobId) });
  const list = useQuery({
    queryKey: queryKeys.applications(jobId, filters),
    queryFn: () => applicationsApi.listForJob(jobId, filters),
    placeholderData: keepPreviousData,
    // Poll while any application for this job is still queued or processing.
    refetchInterval: (q) => pollWhilePending((q.state.data?.pendingCount ?? 0) > 0),
  });

  const setFilter = (key: string, value: string) => {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    next.delete('page');
    setParams(next, { replace: true });
  };
  const setPage = (page: number) => {
    const next = new URLSearchParams(params);
    next.set('page', String(page));
    setParams(next);
  };

  if (job.isPending) return <LoadingBlock />;
  if (job.isError) return <Alert title="Could not load job">{job.error.message}</Alert>;

  const page = filters.page;
  const totalPages = list.data ? Math.max(1, Math.ceil(list.data.total / PAGE_SIZE)) : 1;

  return (
    <>
      <PageHeader
        title={job.data.title}
        subtitle={
          <span className="flex flex-wrap items-center gap-2">
            <JobStatusBadge status={job.data.status} />
            <span>{job.data.applicationCounts.total} applicants</span>
            <span>·</span>
            <Link to={`/jobs/${jobId}`} className="text-indigo-700 hover:underline" target="_blank">
              Public job page ↗
            </Link>
          </span>
        }
        actions={
          <LinkButton variant="secondary" to={`/recruiter/jobs/${jobId}/edit`}>
            Edit job
          </LinkButton>
        }
      />

      <div className="mb-4 flex flex-wrap items-end gap-3">
        <label className="text-sm">
          <span className="mb-1 block font-medium text-slate-700">Review status</span>
          <Select
            aria-label="Filter by review status"
            value={filters.reviewStatus ?? ''}
            onChange={(e) => setFilter('reviewStatus', e.target.value)}
          >
            <option value="">All</option>
            {REVIEW_STATUSES.map((s) => (
              <option key={s} value={s}>
                {reviewLabels[s].label}
              </option>
            ))}
          </Select>
        </label>
        <label className="text-sm">
          <span className="mb-1 block font-medium text-slate-700">AI suggestion</span>
          <Select
            aria-label="Filter by AI suggestion"
            value={filters.aiRecommendation ?? ''}
            onChange={(e) => setFilter('aiRecommendation', e.target.value)}
          >
            <option value="">All</option>
            {AI_RECOMMENDATIONS.map((r) => (
              <option key={r} value={r}>
                {recommendationLabels[r].label}
              </option>
            ))}
          </Select>
        </label>
        {list.data && list.data.pendingCount > 0 && (
          <p className="pb-2 text-sm text-blue-700" aria-live="polite">
            {list.data.pendingCount} resume{list.data.pendingCount === 1 ? '' : 's'} still
            processing; this list updates automatically.
          </p>
        )}
      </div>

      {list.isPending ? (
        <LoadingBlock />
      ) : list.isError ? (
        <Alert title="Could not load applicants">{list.error.message}</Alert>
      ) : list.data.items.length === 0 ? (
        <EmptyState title="No applicants match">
          {filters.reviewStatus || filters.aiRecommendation
            ? 'Try clearing the filters.'
            : 'Share the public job page to start receiving applications.'}
        </EmptyState>
      ) : (
        <>
          <ApplicantsTable items={list.data.items} offset={(page - 1) * PAGE_SIZE} />
          {totalPages > 1 && (
            <div className="mt-4 flex items-center justify-between text-sm">
              <span className="text-slate-600">
                Page {page} of {totalPages}
              </span>
              <div className="flex gap-2">
                <Button variant="secondary" disabled={page <= 1} onClick={() => setPage(page - 1)}>
                  Previous
                </Button>
                <Button
                  variant="secondary"
                  disabled={page >= totalPages}
                  onClick={() => setPage(page + 1)}
                >
                  Next
                </Button>
              </div>
            </div>
          )}
        </>
      )}
      <p className="mt-4 text-xs text-slate-500">
        Ranked by final score (40% embedding similarity + 60% AI analysis). AI suggestions are
        advisory; the review decision is yours.
      </p>
    </>
  );
}

export function ApplicantsTable({
  items,
  offset,
}: {
  items: ApplicationListItemDto[];
  offset: number;
}) {
  return (
    <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white shadow-sm">
      <table className="min-w-full divide-y divide-slate-200 text-sm">
        <thead className="bg-slate-50 text-left text-slate-600">
          <tr>
            <th className="px-4 py-3 font-medium">#</th>
            <th className="px-4 py-3 font-medium">Candidate</th>
            <th className="px-4 py-3 text-right font-medium">Final score</th>
            <th className="px-4 py-3 font-medium">AI suggestion</th>
            <th className="px-4 py-3 font-medium">Processing</th>
            <th className="px-4 py-3 font-medium">Review</th>
            <th className="px-4 py-3 font-medium">Applied</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {items.map((a, i) => (
            <tr
              key={a.id}
              className={a.processingStatus === 'failed' ? 'bg-red-50/40' : 'hover:bg-slate-50'}
            >
              <td className="px-4 py-3 tabular-nums text-slate-500">
                {a.finalScore === null ? '–' : offset + i + 1}
              </td>
              <td className="px-4 py-3">
                <Link
                  to={`/recruiter/applications/${a.id}`}
                  className="font-medium text-indigo-700 hover:underline"
                >
                  {a.candidateName}
                </Link>
                <div className="text-xs text-slate-500">{a.candidateEmail}</div>
              </td>
              <td className="px-4 py-3 text-right text-base font-semibold tabular-nums">
                {formatScore(a.finalScore)}
              </td>
              <td className="px-4 py-3">
                <RecommendationBadge recommendation={a.aiRecommendation} />
              </td>
              <td className="px-4 py-3">
                <ProcessingBadge status={a.processingStatus} />
                {a.processingStatus === 'failed' && a.processingError && (
                  <p className="mt-1 max-w-xs text-xs text-red-700" title={a.processingError}>
                    {a.processingError.length > 80
                      ? `${a.processingError.slice(0, 80)}…`
                      : a.processingError}
                  </p>
                )}
              </td>
              <td className="px-4 py-3">
                <ReviewBadge status={a.reviewStatus} />
              </td>
              <td className="px-4 py-3 whitespace-nowrap text-slate-600">
                {formatDate(a.createdAt)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
