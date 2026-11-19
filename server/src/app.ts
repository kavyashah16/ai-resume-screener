import cookieParser from 'cookie-parser';
import cors from 'cors';
import express, { type Express, type RequestHandler } from 'express';
import helmet from 'helmet';
import { pinoHttp } from 'pino-http';
import type { Db } from './db/client.js';
import type { TokenService } from './lib/jwt.js';
import type { Logger } from './lib/logger.js';
import { requireAuth } from './middleware/auth.js';
import { errorHandler, notFoundHandler } from './middleware/error-handler.js';
import type { ResumeQueue } from './queue/resume-queue.js';
import { createApplicationsRepo } from './repositories/applications-repo.js';
import { createJobsRepo } from './repositories/jobs-repo.js';
import { createUsersRepo } from './repositories/users-repo.js';
import { applicationsRouter, jobApplicationsRouter } from './routes/applications.js';
import { authRouter } from './routes/auth.js';
import { healthRouter } from './routes/health.js';
import { jobsRouter } from './routes/jobs.js';
import { publicRouter } from './routes/public.js';
import { createApplicationsService } from './services/applications-service.js';
import { createApplyService } from './services/apply-service.js';
import { createAuthService } from './services/auth-service.js';
import type { HealthChecks } from './services/health-service.js';
import { createJobsService } from './services/jobs-service.js';
import { createStatusService } from './services/status-service.js';
import type { StorageService } from './storage/storage-service.js';

export interface AppConfig {
  clientOrigin: string;
  cookieSecure: boolean;
  /** Proxy hops to trust for req.ip. 0 = none. */
  trustProxy: number;
}

export interface RateLimiters {
  auth: RequestHandler;
  apply: RequestHandler;
  status: RequestHandler;
}

export interface AppDeps {
  logger: Logger;
  config: AppConfig;
  db: Db;
  tokens: TokenService;
  storage: StorageService;
  resumeQueue: ResumeQueue;
  healthChecks: HealthChecks;
  rateLimiters: RateLimiters;
}

/** Builds the Express app without listening, so tests can drive it with Supertest. */
export function createApp(deps: AppDeps): Express {
  const { config, logger, db, storage, tokens } = deps;

  const jobsRepo = createJobsRepo(db);
  const applicationsRepo = createApplicationsRepo(db);
  const authService = createAuthService(createUsersRepo(db));
  const jobsService = createJobsService({ jobs: jobsRepo, storage, logger });
  const applyService = createApplyService({
    jobs: jobsRepo,
    applications: applicationsRepo,
    storage,
    queue: deps.resumeQueue,
    logger,
  });
  const applicationsService = createApplicationsService({
    applications: applicationsRepo,
    jobs: jobsRepo,
    storage,
    queue: deps.resumeQueue,
    logger,
  });
  const cookie = { secure: config.cookieSecure };
  const authenticated = requireAuth(tokens);

  const app = express();
  app.disable('x-powered-by');
  if (config.trustProxy > 0) app.set('trust proxy', config.trustProxy);

  app.use(helmet());
  app.use(cors({ origin: config.clientOrigin, credentials: true }));
  app.use(
    pinoHttp({
      logger,
      // Health probes are noisy, so don't log them.
      autoLogging: { ignore: (req) => req.url === '/api/health' },
    }),
  );
  app.use(express.json({ limit: '100kb' }));
  app.use(cookieParser());

  app.use('/api/health', healthRouter(deps.healthChecks));
  app.use(
    '/api/auth',
    authRouter({ auth: authService, tokens, cookie, rateLimit: deps.rateLimiters.auth }),
  );
  app.use(
    '/api/jobs',
    authenticated,
    jobsRouter(jobsService),
    jobApplicationsRouter(applicationsService),
  );
  app.use('/api/applications', authenticated, applicationsRouter(applicationsService));
  app.use(
    '/api/public',
    publicRouter({
      jobs: jobsService,
      apply: applyService,
      status: createStatusService(applicationsRepo),
      rateLimits: { apply: deps.rateLimiters.apply, status: deps.rateLimiters.status },
    }),
  );

  app.use(notFoundHandler);
  app.use(errorHandler(logger));
  return app;
}
