import { createBrowserRouter, Navigate, type RouteObject } from 'react-router';
import { AuthLayout, PublicLayout, RecruiterLayout } from './components/layouts';
import { ApplicantsPage } from './features/applications/applicants-page';
import { ApplicationDetailPage } from './features/applications/application-detail-page';
import { LoginPage, RegisterPage } from './features/auth/auth-pages';
import { EditJobPage, JobsListPage, NewJobPage } from './features/jobs/jobs-pages';
import { PublicJobPage } from './features/public/public-job-page';
import { PublicJobsPage } from './features/public/public-jobs-page';
import { StatusPage } from './features/public/status-page';
import { NotFoundPage } from './pages/not-found-page';

export const routes: RouteObject[] = [
  {
    element: <PublicLayout />,
    children: [
      { index: true, element: <PublicJobsPage /> },
      { path: 'jobs/:jobId', element: <PublicJobPage /> },
      { path: 'status', element: <StatusPage /> },
    ],
  },
  {
    path: '/recruiter',
    children: [
      {
        element: <AuthLayout />,
        children: [
          { path: 'login', element: <LoginPage /> },
          { path: 'register', element: <RegisterPage /> },
        ],
      },
      {
        element: <RecruiterLayout />,
        children: [
          { index: true, element: <Navigate to="jobs" replace /> },
          { path: 'jobs', element: <JobsListPage /> },
          { path: 'jobs/new', element: <NewJobPage /> },
          { path: 'jobs/:jobId', element: <ApplicantsPage /> },
          { path: 'jobs/:jobId/edit', element: <EditJobPage /> },
          { path: 'applications/:applicationId', element: <ApplicationDetailPage /> },
        ],
      },
    ],
  },
  { path: '*', element: <NotFoundPage /> },
];

export const router = createBrowserRouter(routes);
