import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render } from '@testing-library/react';
import { createMemoryRouter, RouterProvider, type RouteObject } from 'react-router';

/** Renders routes at `path` with a fresh QueryClient (no retries). */
export function renderRoutes(routes: RouteObject[], path: string) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  return {
    client,
    router,
    ...render(
      <QueryClientProvider client={client}>
        <RouterProvider router={router} />
      </QueryClientProvider>,
    ),
  };
}

/** Mocks fetch by "METHOD /api/path" (query string ignored). Unmatched calls reject. */
export function mockApi(
  handlers: Record<string, (init?: RequestInit) => Response | Promise<Response>>,
) {
  const calls: Array<{ key: string; init?: RequestInit }> = [];
  const fetchMock = (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    const key = `${(init?.method ?? 'GET').toUpperCase()} ${url.split('?')[0] ?? ''}`;
    calls.push({ key, ...(init ? { init } : {}) });
    const handler = handlers[key];
    return handler
      ? Promise.resolve(handler(init))
      : Promise.reject(new Error(`Unhandled request: ${key}`));
  };
  return { fetchMock, calls };
}
