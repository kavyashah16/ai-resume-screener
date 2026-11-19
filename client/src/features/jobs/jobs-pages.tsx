import { createJobSchema, type CreateJobInput, type JobDto } from '@screener/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { JobStatusBadge } from '../../components/status-badges';
import {
  Alert,
  Button,
  Card,
  EmptyState,
  Field,
  Input,
  LinkButton,
  LoadingBlock,
  PageHeader,
  Select,
  Textarea,
} from '../../components/ui';
import { jobsApi, queryKeys } from '../../lib/api';
import { fieldErrors } from '../../lib/api-client';
import { formatDate, pollWhilePending } from '../../lib/format';
import { validate } from '../../lib/form';

export function JobsListPage() {
  const jobs = useQuery({
    queryKey: queryKeys.jobs,
    queryFn: () => jobsApi.list({ pageSize: 100 }),
    // Keep counts fresh while resumes are being processed.
    refetchInterval: (q) =>
      pollWhilePending((q.state.data?.items ?? []).some((j) => j.applicationCounts.pending > 0)),
  });

  return (
    <>
      <PageHeader
        title="My jobs"
        actions={<LinkButton to="/recruiter/jobs/new">New job</LinkButton>}
      />
      {jobs.isPending ? (
        <LoadingBlock />
      ) : jobs.isError ? (
        <Alert title="Could not load jobs">{jobs.error.message}</Alert>
      ) : jobs.data.items.length === 0 ? (
        <EmptyState title="No jobs yet">
          Create your first job posting to start receiving applications.
        </EmptyState>
      ) : (
        <div className="overflow-hidden rounded-lg border border-slate-200 bg-white shadow-sm">
          <table className="min-w-full divide-y divide-slate-200 text-sm">
            <thead className="bg-slate-50 text-left text-slate-600">
              <tr>
                <th className="px-4 py-3 font-medium">Job</th>
                <th className="px-4 py-3 font-medium">Status</th>
                <th className="px-4 py-3 font-medium">Applicants</th>
                <th className="px-4 py-3 font-medium">Created</th>
                <th className="px-4 py-3" />
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {jobs.data.items.map((job) => (
                <JobRow key={job.id} job={job} />
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}

function JobRow({ job }: { job: JobDto }) {
  const { total, pending, failed } = job.applicationCounts;
  return (
    <tr className="hover:bg-slate-50">
      <td className="px-4 py-3">
        <Link
          to={`/recruiter/jobs/${job.id}`}
          className="font-medium text-indigo-700 hover:underline"
        >
          {job.title}
        </Link>
      </td>
      <td className="px-4 py-3">
        <JobStatusBadge status={job.status} />
      </td>
      <td className="px-4 py-3 tabular-nums text-slate-700">
        {total}
        {pending > 0 && <span className="ml-2 text-xs text-blue-700">{pending} processing</span>}
        {failed > 0 && <span className="ml-2 text-xs text-red-700">{failed} failed</span>}
      </td>
      <td className="px-4 py-3 text-slate-600">{formatDate(job.createdAt)}</td>
      <td className="px-4 py-3 text-right">
        <Link to={`/recruiter/jobs/${job.id}/edit`} className="text-slate-600 hover:text-slate-900">
          Edit
        </Link>
      </td>
    </tr>
  );
}

const emptyJob: CreateJobInput = { title: '', description: '', requirements: '', status: 'open' };

function JobForm({
  initial,
  submitLabel,
  pending,
  serverError,
  serverFieldErrors,
  onSubmit,
}: {
  initial: CreateJobInput;
  submitLabel: string;
  pending: boolean;
  serverError?: string | undefined;
  serverFieldErrors: Record<string, string>;
  onSubmit: (values: CreateJobInput) => void;
}) {
  const [values, setValues] = useState(initial);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const shown = { ...serverFieldErrors, ...errors };

  const submit = (e: { preventDefault: () => void }) => {
    e.preventDefault();
    const v = validate(createJobSchema, values);
    if (!v.ok) {
      setErrors(v.errors);
      return;
    }
    setErrors({});
    onSubmit(v.data);
  };

  return (
    <form className="space-y-5" onSubmit={submit} noValidate>
      {serverError && <Alert>{serverError}</Alert>}
      <Field id="title" label="Job title" error={shown.title}>
        <Input
          id="title"
          value={values.title}
          onChange={(e) => setValues({ ...values, title: e.target.value })}
        />
      </Field>
      <Field id="description" label="Description" error={shown.description}>
        <Textarea
          id="description"
          rows={8}
          value={values.description}
          onChange={(e) => setValues({ ...values, description: e.target.value })}
        />
      </Field>
      <Field
        id="requirements"
        label="Requirements"
        error={shown.requirements}
        hint="One requirement per line works best. The AI cites these when explaining its suggestion."
      >
        <Textarea
          id="requirements"
          rows={6}
          value={values.requirements}
          onChange={(e) => setValues({ ...values, requirements: e.target.value })}
        />
      </Field>
      <Field id="status" label="Status" error={shown.status}>
        <Select
          id="status"
          value={values.status}
          onChange={(e) => setValues({ ...values, status: e.target.value as 'open' | 'closed' })}
          className="max-w-xs"
        >
          <option value="open">Open (accepting applications)</option>
          <option value="closed">Closed</option>
        </Select>
      </Field>
      <Button type="submit" loading={pending}>
        {submitLabel}
      </Button>
    </form>
  );
}

export function NewJobPage() {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const create = useMutation({
    mutationFn: jobsApi.create,
    onSuccess: (job) => {
      void qc.invalidateQueries({ queryKey: queryKeys.jobs });
      void navigate(`/recruiter/jobs/${job.id}`);
    },
  });
  const serverFields = fieldErrors(create.error);

  return (
    <>
      <PageHeader title="New job" />
      <Card className="max-w-3xl">
        <JobForm
          initial={emptyJob}
          submitLabel="Create job"
          pending={create.isPending}
          serverError={Object.keys(serverFields).length ? undefined : create.error?.message}
          serverFieldErrors={serverFields}
          onSubmit={(v) => create.mutate(v)}
        />
      </Card>
    </>
  );
}

export function EditJobPage() {
  const { jobId = '' } = useParams();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const job = useQuery({ queryKey: queryKeys.job(jobId), queryFn: () => jobsApi.get(jobId) });
  const update = useMutation({
    mutationFn: (v: CreateJobInput) => jobsApi.update(jobId, v),
    onSuccess: (updated) => {
      qc.setQueryData(queryKeys.job(jobId), updated);
      void qc.invalidateQueries({ queryKey: queryKeys.jobs });
      void navigate(`/recruiter/jobs/${jobId}`);
    },
  });
  const remove = useMutation({
    mutationFn: () => jobsApi.remove(jobId),
    onSuccess: () => {
      qc.removeQueries({ queryKey: queryKeys.job(jobId) });
      void qc.invalidateQueries({ queryKey: queryKeys.jobs });
      void navigate('/recruiter/jobs', { replace: true });
    },
  });

  if (job.isPending) return <LoadingBlock />;
  if (job.isError) return <Alert title="Could not load job">{job.error.message}</Alert>;

  const serverFields = fieldErrors(update.error);
  const { total } = job.data.applicationCounts;

  return (
    <>
      <PageHeader
        title="Edit job"
        subtitle={
          <Link to={`/recruiter/jobs/${jobId}`} className="text-indigo-700 hover:underline">
            ← Back to applicants
          </Link>
        }
      />
      <Card className="max-w-3xl">
        <JobForm
          initial={job.data}
          submitLabel="Save changes"
          pending={update.isPending}
          serverError={Object.keys(serverFields).length ? undefined : update.error?.message}
          serverFieldErrors={serverFields}
          onSubmit={(v) => update.mutate(v)}
        />
        <p className="mt-4 text-sm text-slate-500">
          Editing the title, description or requirements refreshes the job embedding for new
          applications. Existing scores are not recalculated.
        </p>
      </Card>

      <Card className="mt-6 max-w-3xl border-red-200">
        <h2 className="font-semibold text-red-700">Delete job</h2>
        <p className="mt-1 text-sm text-slate-600">
          Permanently deletes this job, its {total} application{total === 1 ? '' : 's'} and the
          uploaded resumes.
        </p>
        {remove.isError && <Alert>{remove.error.message}</Alert>}
        <Button
          variant="danger"
          className="mt-3"
          loading={remove.isPending}
          onClick={() => {
            if (window.confirm(`Delete "${job.data.title}" and all its applications?`)) {
              remove.mutate();
            }
          }}
        >
          Delete job
        </Button>
      </Card>
    </>
  );
}
