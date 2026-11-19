import {
  applyFieldsSchema,
  RESUME_ACCEPT,
  RESUME_MAX_BYTES,
  type PublicJobDto,
} from '@screener/shared';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import { Link, useParams } from 'react-router';
import { Alert, Button, Card, Field, Input, LinkButton, LoadingBlock } from '../../components/ui';
import { publicApi, queryKeys } from '../../lib/api';
import { ApiError, fieldErrors } from '../../lib/api-client';
import { formatBytes, formatDate } from '../../lib/format';
import { validate } from '../../lib/form';
import { validateResumeFile } from '../../lib/resume-file';

export function PublicJobPage() {
  const { jobId = '' } = useParams();
  const job = useQuery({
    queryKey: queryKeys.publicJob(jobId),
    queryFn: () => publicApi.getJob(jobId),
  });

  if (job.isPending) return <LoadingBlock />;
  if (job.isError) {
    return job.error instanceof ApiError && job.error.status === 404 ? (
      <Card className="text-center">
        <h1 className="text-xl font-semibold">Job not found</h1>
        <p className="mt-2 text-slate-600">This job posting does not exist or was removed.</p>
        <LinkButton to="/" className="mt-4">
          See open positions
        </LinkButton>
      </Card>
    ) : (
      <Alert title="Could not load the job">{job.error.message}</Alert>
    );
  }

  return (
    <div className="grid gap-8 lg:grid-cols-5">
      <article className="lg:col-span-3">
        <Link to="/" className="text-sm text-indigo-700 hover:underline">
          ← All open positions
        </Link>
        <h1 className="mt-2 text-3xl font-semibold tracking-tight">{job.data.title}</h1>
        <p className="mt-1 text-sm text-slate-500">Posted {formatDate(job.data.createdAt)}</p>
        <section className="mt-6">
          <h2 className="text-lg font-semibold">About the role</h2>
          <p className="mt-2 whitespace-pre-line leading-relaxed text-slate-700">
            {job.data.description}
          </p>
        </section>
        <section className="mt-6">
          <h2 className="text-lg font-semibold">Requirements</h2>
          <p className="mt-2 whitespace-pre-line leading-relaxed text-slate-700">
            {job.data.requirements}
          </p>
        </section>
      </article>
      <aside className="lg:col-span-2">
        <div className="lg:sticky lg:top-6">
          {job.data.status === 'open' ? (
            <ApplySection job={job.data} />
          ) : (
            <Alert tone="gray" title="Applications closed">
              This position is no longer accepting applications.
            </Alert>
          )}
        </div>
      </aside>
    </div>
  );
}

function ApplySection({ job }: { job: PublicJobDto }) {
  const [submittedId, setSubmittedId] = useState<string | null>(null);
  return submittedId ? (
    <ApplySuccess applicationId={submittedId} jobTitle={job.title} />
  ) : (
    <ApplyForm jobId={job.id} onSubmitted={setSubmittedId} />
  );
}

export function ApplyForm({
  jobId,
  onSubmitted,
}: {
  jobId: string;
  onSubmitted: (applicationId: string) => void;
}) {
  const [values, setValues] = useState({ name: '', email: '' });
  const [file, setFile] = useState<File | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const fileInput = useRef<HTMLInputElement>(null);

  const apply = useMutation({
    mutationFn: (input: { name: string; email: string; resume: File }) =>
      publicApi.apply(jobId, input),
    onSuccess: (res) => onSubmitted(res.applicationId),
    onError: (err) => setErrors(fieldErrors(err)),
  });

  const submit = (e: { preventDefault: () => void }) => {
    e.preventDefault();
    const v = validate(applyFieldsSchema, values);
    const fileError = validateResumeFile(file);
    const next = { ...(v.ok ? {} : v.errors), ...(fileError ? { resume: fileError } : {}) };
    setErrors(next);
    if (!v.ok || fileError || !file) return;
    apply.mutate({ name: v.data.name, email: v.data.email, resume: file });
  };

  const serverError = (() => {
    const err = apply.error;
    if (!(err instanceof ApiError) || Object.keys(fieldErrors(err)).length) return undefined;
    switch (err.code) {
      case 'DUPLICATE_APPLICATION':
        return 'You have already applied to this job with this email address. You can check your application status instead.';
      case 'JOB_CLOSED':
        return 'Sorry, this job just stopped accepting applications.';
      case 'RATE_LIMITED':
        return 'Too many attempts. Please wait a few minutes and try again.';
      default:
        return err.message;
    }
  })();

  return (
    <Card>
      <h2 className="text-lg font-semibold">Apply for this job</h2>
      <form className="mt-4 space-y-4" onSubmit={submit} noValidate>
        {serverError && (
          <Alert>
            {serverError}
            {apply.error instanceof ApiError && apply.error.code === 'DUPLICATE_APPLICATION' && (
              <>
                {' '}
                <Link to="/status" className="font-medium underline">
                  Check status
                </Link>
              </>
            )}
          </Alert>
        )}
        <Field id="apply-name" label="Full name" error={errors.name}>
          <Input
            id="apply-name"
            autoComplete="name"
            value={values.name}
            onChange={(e) => setValues({ ...values, name: e.target.value })}
          />
        </Field>
        <Field id="apply-email" label="Email" error={errors.email}>
          <Input
            id="apply-email"
            type="email"
            autoComplete="email"
            value={values.email}
            onChange={(e) => setValues({ ...values, email: e.target.value })}
          />
        </Field>
        <Field
          id="apply-resume"
          label="Resume"
          error={errors.resume}
          hint={`PDF or DOCX, up to ${formatBytes(RESUME_MAX_BYTES)}. Scanned image PDFs cannot be read.`}
        >
          <input
            ref={fileInput}
            id="apply-resume"
            type="file"
            accept={RESUME_ACCEPT}
            className="block w-full text-sm text-slate-700 file:mr-3 file:rounded-md file:border-0 file:bg-indigo-50 file:px-3 file:py-2 file:text-sm file:font-semibold file:text-indigo-700 hover:file:bg-indigo-100"
            onChange={(e) => {
              const chosen = e.target.files?.[0] ?? null;
              setFile(chosen);
              const fileError = chosen ? validateResumeFile(chosen) : null;
              setErrors((prev) => {
                const { resume: _r, ...rest } = prev;
                return fileError ? { ...rest, resume: fileError } : rest;
              });
            }}
          />
          {file && !errors.resume && (
            <p className="text-xs text-slate-500">
              {file.name} · {formatBytes(file.size)}
            </p>
          )}
        </Field>
        <Button type="submit" className="w-full" loading={apply.isPending}>
          Submit application
        </Button>
        <p className="text-xs text-slate-500">
          Your resume is screened with the help of AI against the job requirements. A recruiter
          reviews every application and makes the decision.
        </p>
      </form>
    </Card>
  );
}

export function ApplySuccess({
  applicationId,
  jobTitle,
}: {
  applicationId: string;
  jobTitle: string;
}) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(applicationId);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  return (
    <Card className="border-emerald-200">
      <h2 className="text-lg font-semibold text-emerald-800">Application submitted</h2>
      <p className="mt-2 text-sm text-slate-700">
        Thanks for applying for <strong>{jobTitle}</strong>. Save your application ID: together with
        your email address, it lets you check your status at any time.
      </p>
      <div className="mt-4">
        <label
          htmlFor="application-id"
          className="text-xs font-medium tracking-wide text-slate-500 uppercase"
        >
          Application ID
        </label>
        <div className="mt-1 flex gap-2">
          <Input
            id="application-id"
            readOnly
            value={applicationId}
            className="font-mono text-xs"
            onFocus={(e) => e.target.select()}
          />
          <Button variant="secondary" onClick={() => void copy()}>
            {copied ? 'Copied!' : 'Copy'}
          </Button>
        </div>
      </div>
      <LinkButton
        variant="secondary"
        className="mt-4 w-full"
        to={`/status?id=${encodeURIComponent(applicationId)}`}
      >
        Check application status
      </LinkButton>
    </Card>
  );
}
