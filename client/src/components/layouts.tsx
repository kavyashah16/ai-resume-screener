import { Link, NavLink, Navigate, Outlet, useLocation, useNavigate } from 'react-router';
import { useLogout, useMe } from '../features/auth/use-auth';
import { Alert, Button, LoadingBlock } from './ui';

function Brand({ to }: { to: string }) {
  return (
    <Link to={to} className="flex items-center gap-2 font-semibold text-slate-900">
      <span className="grid h-7 w-7 place-items-center rounded-md bg-indigo-600 text-xs font-bold text-white">
        RS
      </span>
      AI Resume Screener
    </Link>
  );
}

const navClass = ({ isActive }: { isActive: boolean }) =>
  `rounded-md px-3 py-2 text-sm font-medium ${
    isActive ? 'bg-slate-100 text-slate-900' : 'text-slate-600 hover:text-slate-900'
  }`;

export function PublicLayout() {
  return (
    <div className="min-h-screen">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-4 px-4 py-3">
          <Brand to="/" />
          <nav className="flex items-center gap-1">
            <NavLink to="/" end className={navClass}>
              Open jobs
            </NavLink>
            <NavLink to="/status" className={navClass}>
              Check application status
            </NavLink>
            <NavLink to="/recruiter" className={navClass}>
              Recruiters
            </NavLink>
          </nav>
        </div>
      </header>
      <main className="mx-auto max-w-5xl px-4 py-8">
        <Outlet />
      </main>
    </div>
  );
}

/** Centered card layout for login/register. */
export function AuthLayout() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center px-4 py-12">
      <div className="mb-6">
        <Brand to="/" />
      </div>
      <div className="w-full max-w-sm">
        <Outlet />
      </div>
    </div>
  );
}

/** Protected recruiter shell. Redirects to login when there is no session. */
export function RecruiterLayout() {
  const me = useMe();
  const logout = useLogout();
  const navigate = useNavigate();
  const location = useLocation();

  if (me.isPending) return <LoadingBlock />;
  if (me.isError) {
    return (
      <div className="mx-auto max-w-md p-8">
        <Alert title="Could not load your session">{me.error.message}</Alert>
      </div>
    );
  }
  if (!me.data) {
    const next = encodeURIComponent(location.pathname + location.search);
    return <Navigate to={`/recruiter/login?next=${next}`} replace />;
  }

  return (
    <div className="min-h-screen">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-3">
          <div className="flex items-center gap-6">
            <Brand to="/recruiter/jobs" />
            <nav className="flex items-center gap-1">
              <NavLink to="/recruiter/jobs" className={navClass}>
                My jobs
              </NavLink>
            </nav>
          </div>
          <div className="flex items-center gap-3 text-sm">
            <span className="hidden text-slate-600 sm:inline">{me.data.name}</span>
            <Button
              variant="secondary"
              loading={logout.isPending}
              onClick={() =>
                logout.mutate(undefined, {
                  onSettled: () => void navigate('/recruiter/login', { replace: true }),
                })
              }
            >
              Log out
            </Button>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-4 py-8">
        <Outlet />
      </main>
    </div>
  );
}
