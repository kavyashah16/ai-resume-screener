import { useQuery } from '@tanstack/react-query';
import { Link, useSearchParams } from 'react-router';
import { Alert, Button, EmptyState, LoadingBlock, PageHeader } from '../../components/ui';
import { publicApi, queryKeys } from '../../lib/api';
import { formatDate } from '../../lib/format';

const PAGE_SIZE = 20;

export function PublicJobsPage() {
  const [params, setParams] = useSearchParams();
  const page = Math.max(1, Number(params.get('page') ?? '1') || 1);
  const jobs = useQuery({
    queryKey: queryKeys.publicJobs(page),
    queryFn: () => publicApi.listJobs({ page, pageSize: PAGE_SIZE }),
  });

  const totalPages = jobs.data ? Math.max(1, Math.ceil(jobs.data.total / PAGE_SIZE)) : 1;

  return (
    <>
      <PageHeader
        title="Open positions"
        subtitle="Apply with your resume in a minute. No account needed."
      />
      {jobs.isPending ? (
        <LoadingBlock />
      ) : jobs.isError ? (
        <Alert title="Could not load jobs">{jobs.error.message}</Alert>
      ) : jobs.data.items.length === 0 ? (
        <EmptyState title="No open positions right now">Please check back later.</EmptyState>
      ) : (
        <ul className="space-y-3">
          {jobs.data.items.map((job) => (
            <li key={job.id}>
              <Link
                to={`/jobs/${job.id}`}
                className="block rounded-lg border border-slate-200 bg-white p-5 shadow-sm transition hover:border-indigo-300 hover:shadow"
              >
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <h2 className="text-lg font-semibold text-slate-900">{job.title}</h2>
                  <span className="text-sm text-slate-500">Posted {formatDate(job.createdAt)}</span>
                </div>
                <p className="mt-2 line-clamp-2 text-sm text-slate-600">{job.description}</p>
                <span className="mt-3 inline-block text-sm font-medium text-indigo-700">
                  View and apply →
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      {totalPages > 1 && (
        <div className="mt-6 flex justify-between">
          <Button
            variant="secondary"
            disabled={page <= 1}
            onClick={() => setParams({ page: String(page - 1) })}
          >
            Previous
          </Button>
          <Button
            variant="secondary"
            disabled={page >= totalPages}
            onClick={() => setParams({ page: String(page + 1) })}
          >
            Next
          </Button>
        </div>
      )}
    </>
  );
}
