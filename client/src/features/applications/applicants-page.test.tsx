import type { ApplicationListItemDto, ApplicationListResponse, JobDto } from '@screener/shared';
import { screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { mockApi, renderRoutes } from '../../test/render';
import { ApplicantsPage } from './applicants-page';

const jobId = '11111111-1111-4111-8111-111111111111';

const job: JobDto = {
  id: jobId,
  title: 'Backend Engineer',
  description: 'd',
  requirements: 'r',
  status: 'open',
  createdAt: '2026-11-01T00:00:00.000Z',
  updatedAt: '2026-11-01T00:00:00.000Z',
  applicationCounts: { total: 3, pending: 1, scored: 1, failed: 1 },
};

const base: ApplicationListItemDto = {
  id: 'a',
  candidateName: 'Ada',
  candidateEmail: 'ada@example.com',
  processingStatus: 'scored',
  processingError: null,
  similarityScore: 70,
  llmScore: 90,
  finalScore: 82,
  aiRecommendation: 'shortlist',
  reviewStatus: 'new',
  createdAt: '2026-11-02T00:00:00.000Z',
};

function listResponse(pendingCount: number): ApplicationListResponse {
  return {
    items: [
      base,
      {
        ...base,
        id: 'b',
        candidateName: 'Bo',
        processingStatus: 'failed',
        processingError: 'No readable text found in the PDF. It may be a scanned image.',
        similarityScore: null,
        llmScore: null,
        finalScore: null,
        aiRecommendation: null,
      },
      {
        ...base,
        id: 'c',
        candidateName: 'Cy',
        processingStatus: 'processing',
        similarityScore: null,
        llmScore: null,
        finalScore: null,
        aiRecommendation: null,
      },
    ],
    total: 3,
    page: 1,
    pageSize: 25,
    pendingCount,
  };
}

function setup(pendingCount: number) {
  const api = mockApi({
    [`GET /api/jobs/${jobId}`]: () => Response.json(job),
    [`GET /api/jobs/${jobId}/applications`]: () => Response.json(listResponse(pendingCount)),
  });
  vi.spyOn(globalThis, 'fetch').mockImplementation(api.fetchMock);
  renderRoutes(
    [{ path: '/recruiter/jobs/:jobId', element: <ApplicantsPage /> }],
    `/recruiter/jobs/${jobId}`,
  );
  return api;
}

describe('ApplicantsPage', () => {
  it('shows the ranked table with AI suggestion labels and a clear failed state', async () => {
    setup(1);
    const table = await screen.findByRole('table');
    const rows = within(table).getAllByRole('row').slice(1);

    expect(within(rows[0]!).getByText('Ada')).toBeInTheDocument();
    expect(within(rows[0]!).getByText('82')).toBeInTheDocument();
    expect(within(rows[0]!).getByText('AI suggests:')).toBeInTheDocument();
    expect(within(rows[0]!).getByText('Shortlist')).toBeInTheDocument();

    expect(within(rows[1]!).getByText('Failed')).toBeInTheDocument();
    expect(within(rows[1]!).getByText(/scanned image/)).toBeInTheDocument();

    expect(within(rows[2]!).getByText('Processing')).toBeInTheDocument();
    expect(
      screen.getByText(/still\s+processing; this list updates automatically/),
    ).toBeInTheDocument();
  });

  it('polls while applications are pending', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      const api = setup(1);
      await screen.findByRole('table');
      const listCalls = () => api.calls.filter((c) => c.key.endsWith('/applications')).length;
      const before = listCalls();
      await vi.advanceTimersByTimeAsync(3100);
      expect(listCalls()).toBeGreaterThan(before);
    } finally {
      vi.useRealTimers();
    }
  });

  it('does not poll once nothing is pending', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      const api = setup(0);
      await screen.findByRole('table');
      const listCalls = () => api.calls.filter((c) => c.key.endsWith('/applications')).length;
      const before = listCalls();
      await vi.advanceTimersByTimeAsync(10_000);
      expect(listCalls()).toBe(before);
    } finally {
      vi.useRealTimers();
    }
  });
});
