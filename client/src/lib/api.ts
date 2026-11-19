import type {
  ApplicationDetailDto,
  ApplicationListResponse,
  ApplyResponse,
  CandidateStatusResponse,
  CreateJobInput,
  JobDto,
  ListApplicationsQuery,
  LoginInput,
  Paginated,
  PublicJobDto,
  RegisterInput,
  ReviewUpdateInput,
  StatusLookupInput,
  UpdateJobInput,
  UserDto,
} from '@screener/shared';
import { ApiError, apiJson, jsonBody } from './api-client';

function query(params: Record<string, string | number | undefined>): string {
  const search = new URLSearchParams();
  for (const [k, v] of Object.entries(params))
    if (v !== undefined && v !== '') search.set(k, String(v));
  const s = search.toString();
  return s ? `?${s}` : '';
}

export const authApi = {
  /** Resolves to null when not logged in. */
  async me(): Promise<UserDto | null> {
    try {
      return (await apiJson<{ user: UserDto }>('/auth/me')).user;
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) return null;
      throw err;
    }
  },
  login: async (input: LoginInput) =>
    (await apiJson<{ user: UserDto }>('/auth/login', jsonBody('POST', input))).user,
  register: async (input: RegisterInput) =>
    (await apiJson<{ user: UserDto }>('/auth/register', jsonBody('POST', input))).user,
  logout: () => apiJson<undefined>('/auth/logout', { method: 'POST' }),
};

export const jobsApi = {
  list: (params: { page?: number; pageSize?: number } = {}) =>
    apiJson<Paginated<JobDto>>(`/jobs${query(params)}`),
  get: (id: string) => apiJson<JobDto>(`/jobs/${id}`),
  create: (input: CreateJobInput) => apiJson<JobDto>('/jobs', jsonBody('POST', input)),
  update: (id: string, input: UpdateJobInput) =>
    apiJson<JobDto>(`/jobs/${id}`, jsonBody('PATCH', input)),
  remove: (id: string) => apiJson<undefined>(`/jobs/${id}`, { method: 'DELETE' }),
};

export const applicationsApi = {
  listForJob: (jobId: string, params: ListApplicationsQuery) =>
    apiJson<ApplicationListResponse>(`/jobs/${jobId}/applications${query({ ...params })}`),
  get: (id: string) => apiJson<ApplicationDetailDto>(`/applications/${id}`),
  review: (id: string, input: ReviewUpdateInput) =>
    apiJson<ApplicationDetailDto>(`/applications/${id}/review`, jsonBody('PATCH', input)),
  retry: (id: string) =>
    apiJson<ApplicationDetailDto>(`/applications/${id}/retry`, { method: 'POST' }),
};

export const publicApi = {
  listJobs: (params: { page?: number; pageSize?: number } = {}) =>
    apiJson<Paginated<PublicJobDto>>(`/public/jobs${query(params)}`),
  getJob: (id: string) => apiJson<PublicJobDto>(`/public/jobs/${id}`),
  apply: (jobId: string, form: { name: string; email: string; resume: File }) => {
    const body = new FormData();
    body.set('name', form.name);
    body.set('email', form.email);
    body.set('resume', form.resume);
    return apiJson<ApplyResponse>(`/public/jobs/${jobId}/apply`, { method: 'POST', body });
  },
  status: (input: StatusLookupInput) =>
    apiJson<CandidateStatusResponse>('/public/applications/status', jsonBody('POST', input)),
};

export const queryKeys = {
  me: ['me'] as const,
  jobs: ['jobs'] as const,
  job: (id: string) => ['jobs', id] as const,
  applications: (jobId: string, params: ListApplicationsQuery) =>
    ['jobs', jobId, 'applications', params] as const,
  application: (id: string) => ['applications', id] as const,
  publicJobs: (page: number) => ['public', 'jobs', page] as const,
  publicJob: (id: string) => ['public', 'jobs', 'detail', id] as const,
};
