import { LinkButton } from '../components/ui';

export function NotFoundPage() {
  return (
    <main className="mx-auto max-w-md px-4 py-24 text-center">
      <p className="text-sm font-semibold text-indigo-600">404</p>
      <h1 className="mt-2 text-2xl font-semibold">Page not found</h1>
      <p className="mt-2 text-slate-600">The page you are looking for does not exist.</p>
      <LinkButton to="/" className="mt-6">
        Go to open jobs
      </LinkButton>
    </main>
  );
}
