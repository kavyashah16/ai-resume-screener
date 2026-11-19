import { emailSchema, type CandidateStatusResponse } from '@screener/shared';
import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';
import { useSearchParams } from 'react-router';
import { Alert, Badge, Button, Card, Field, Input, PageHeader } from '../../components/ui';
import { publicApi } from '../../lib/api';
import { ApiError } from '../../lib/api-client';
import { formatDateTime } from '../../lib/format';
import { candidateProcessingLabels, candidateStatusLabels } from '../../lib/labels';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function StatusPage() {
  const [params] = useSearchParams();
  // The application ID may come from the success screen link; the email never goes in the URL.
  const [values, setValues] = useState({ applicationId: params.get('id') ?? '', email: '' });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const lookup = useMutation({ mutationFn: publicApi.status });

  const submit = (e: { preventDefault: () => void }) => {
    e.preventDefault();
    const next: Record<string, string> = {};
    if (!UUID.test(values.applicationId.trim())) {
      next.applicationId = 'Enter the application ID you received after applying.';
    }
    if (!emailSchema.safeParse(values.email).success) next.email = 'Enter a valid email address';
    setErrors(next);
    if (Object.keys(next).length === 0) {
      lookup.mutate({ applicationId: values.applicationId.trim(), email: values.email });
    }
  };

  const errorText = (() => {
    const err = lookup.error;
    if (!err) return undefined;
    if (err instanceof ApiError && err.status === 404) {
      return 'We could not find an application with that ID and email address. Check both and try again.';
    }
    if (err instanceof ApiError && err.code === 'RATE_LIMITED') {
      return 'Too many lookups. Please wait a few minutes and try again.';
    }
    return err.message;
  })();

  return (
    <div className="mx-auto max-w-xl">
      <PageHeader
        title="Check your application status"
        subtitle="Use the application ID you received after applying, and the email you applied with."
      />
      <Card>
        <form className="space-y-4" onSubmit={submit} noValidate>
          <Field id="status-id" label="Application ID" error={errors.applicationId}>
            <Input
              id="status-id"
              className="font-mono"
              placeholder="e.g. 0f180db8-7290-45ca-bf07-e63d9634f781"
              value={values.applicationId}
              onChange={(e) => setValues({ ...values, applicationId: e.target.value })}
            />
          </Field>
          <Field id="status-email" label="Email" error={errors.email}>
            <Input
              id="status-email"
              type="email"
              autoComplete="email"
              value={values.email}
              onChange={(e) => setValues({ ...values, email: e.target.value })}
            />
          </Field>
          {errorText && <Alert>{errorText}</Alert>}
          <Button type="submit" loading={lookup.isPending}>
            Check status
          </Button>
        </form>
      </Card>
      {lookup.data && <StatusResult result={lookup.data} />}
    </div>
  );
}

export function StatusResult({ result }: { result: CandidateStatusResponse }) {
  const status = candidateStatusLabels[result.status];
  return (
    <Card className="mt-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-semibold">{result.jobTitle}</h2>
        <Badge tone={status.tone}>{status.label}</Badge>
      </div>
      <p className="mt-3 text-slate-700">{status.description}</p>
      <dl className="mt-4 grid grid-cols-2 gap-3 text-sm">
        <div>
          <dt className="text-slate-500">Submitted</dt>
          <dd className="font-medium">{formatDateTime(result.submittedAt)}</dd>
        </div>
        <div>
          <dt className="text-slate-500">Processing</dt>
          <dd className="font-medium">{candidateProcessingLabels[result.processingState]}</dd>
        </div>
      </dl>
    </Card>
  );
}
