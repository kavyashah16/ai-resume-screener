import type { CandidateStatusResponse, PublicJobDto } from '@screener/shared';
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { mockApi, renderRoutes } from '../../test/render';
import { PublicJobPage } from './public-job-page';
import { StatusPage } from './status-page';

const jobId = '22222222-2222-4222-8222-222222222222';
const appId = '33333333-3333-4333-8333-333333333333';

const job: PublicJobDto = {
  id: jobId,
  title: 'Frontend Engineer',
  description: 'Build UIs.',
  requirements: 'React',
  status: 'open',
  createdAt: '2026-11-01T00:00:00.000Z',
};

function renderJobPage(applyResponse: () => Response, jobOverrides: Partial<PublicJobDto> = {}) {
  const api = mockApi({
    [`GET /api/public/jobs/${jobId}`]: () => Response.json({ ...job, ...jobOverrides }),
    [`POST /api/public/jobs/${jobId}/apply`]: applyResponse,
  });
  vi.spyOn(globalThis, 'fetch').mockImplementation(api.fetchMock);
  renderRoutes([{ path: '/jobs/:jobId', element: <PublicJobPage /> }], `/jobs/${jobId}`);
  return api;
}

async function fillForm(resume: File) {
  fireEvent.change(await screen.findByLabelText('Full name'), { target: { value: 'Pat Doe' } });
  fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'pat@example.com' } });
  fireEvent.change(screen.getByLabelText('Resume'), { target: { files: [resume] } });
}

describe('PublicJobPage apply form', () => {
  it('blocks unsupported files on the client without calling the API', async () => {
    const api = renderJobPage(() => Response.json({ applicationId: appId }, { status: 201 }));
    await fillForm(new File(['x'], 'photo.png', { type: 'image/png' }));

    expect(await screen.findByText('Only PDF and DOCX files are accepted.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Submit application' }));
    await new Promise((r) => setTimeout(r, 20));
    expect(api.calls.some((c) => c.key.startsWith('POST'))).toBe(false);
  });

  it('submits multipart data and shows a copyable application ID', async () => {
    const api = renderJobPage(() => Response.json({ applicationId: appId }, { status: 201 }));
    await fillForm(new File(['%PDF-1.4'], 'cv.pdf', { type: 'application/pdf' }));
    fireEvent.click(screen.getByRole('button', { name: 'Submit application' }));

    expect(await screen.findByText('Application submitted')).toBeInTheDocument();
    expect(screen.getByLabelText('Application ID')).toHaveValue(appId);
    expect(screen.getByRole('link', { name: 'Check application status' })).toHaveAttribute(
      'href',
      `/status?id=${appId}`,
    );

    const post = api.calls.find((c) => c.key.startsWith('POST'));
    const body = post?.init?.body as FormData;
    expect(body.get('name')).toBe('Pat Doe');
    expect(body.get('email')).toBe('pat@example.com');
    expect((body.get('resume') as File).name).toBe('cv.pdf');

    const writeText = vi.fn(() => Promise.resolve());
    Object.assign(navigator, { clipboard: { writeText } });
    fireEvent.click(screen.getByRole('button', { name: 'Copy' }));
    await waitFor(() => expect(writeText).toHaveBeenCalledWith(appId));
    expect(await screen.findByRole('button', { name: 'Copied!' })).toBeInTheDocument();
  });

  it('explains a duplicate application', async () => {
    renderJobPage(() =>
      Response.json({ error: { code: 'DUPLICATE_APPLICATION', message: 'dup' } }, { status: 409 }),
    );
    await fillForm(new File(['%PDF-1.4'], 'cv.pdf', { type: 'application/pdf' }));
    fireEvent.click(screen.getByRole('button', { name: 'Submit application' }));
    expect(await screen.findByText(/already applied to this job/)).toBeInTheDocument();
  });

  it('hides the form for closed jobs', async () => {
    renderJobPage(() => new Response(null, { status: 500 }), { status: 'closed' });
    expect(await screen.findByText('Applications closed')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Submit application' })).not.toBeInTheDocument();
  });
});

describe('StatusPage', () => {
  it('prefills the ID from the URL, posts the lookup and shows a friendly status', async () => {
    const result: CandidateStatusResponse = {
      applicationId: appId,
      jobTitle: 'Frontend Engineer',
      submittedAt: '2026-11-02T10:00:00.000Z',
      processingState: 'processed',
      status: 'shortlisted',
    };
    const api = mockApi({
      'POST /api/public/applications/status': () => Response.json(result),
    });
    vi.spyOn(globalThis, 'fetch').mockImplementation(api.fetchMock);
    renderRoutes([{ path: '/status', element: <StatusPage /> }], `/status?id=${appId}`);

    expect(await screen.findByLabelText('Application ID')).toHaveValue(appId);
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'pat@example.com' } });
    fireEvent.click(screen.getByRole('button', { name: 'Check status' }));

    expect(await screen.findByText('Shortlisted')).toBeInTheDocument();
    expect(screen.getByText(/you have been shortlisted/)).toBeInTheDocument();
    const sent = api.calls[0]?.init?.body;
    expect(typeof sent).toBe('string');
    const body = JSON.parse(sent as string) as Record<string, string>;
    expect(body).toEqual({ applicationId: appId, email: 'pat@example.com' });
  });

  it('shows one generic message when not found', async () => {
    const api = mockApi({
      'POST /api/public/applications/status': () =>
        Response.json({ error: { code: 'NOT_FOUND', message: 'x' } }, { status: 404 }),
    });
    vi.spyOn(globalThis, 'fetch').mockImplementation(api.fetchMock);
    renderRoutes([{ path: '/status', element: <StatusPage /> }], '/status');

    fireEvent.change(await screen.findByLabelText('Application ID'), { target: { value: appId } });
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'pat@example.com' } });
    fireEvent.click(screen.getByRole('button', { name: 'Check status' }));
    expect(await screen.findByText(/could not find an application/)).toBeInTheDocument();
  });
});
