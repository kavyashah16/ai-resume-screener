import {
  applyFieldsSchema,
  paginationQuerySchema,
  statusLookupSchema,
  uuidParamSchema,
  type ApplyResponse,
} from '@screener/shared';
import { Router, type RequestHandler } from 'express';
import { NotFoundError } from '../lib/errors.js';
import { resumeUpload } from '../middleware/upload.js';
import type { ApplyService } from '../services/apply-service.js';
import type { JobsService } from '../services/jobs-service.js';
import { STATUS_NOT_FOUND, type StatusService } from '../services/status-service.js';

export interface PublicRouterDeps {
  jobs: JobsService;
  apply: ApplyService;
  status: StatusService;
  rateLimits: { apply: RequestHandler; status: RequestHandler };
}

/** A malformed id is just "not found" for candidates. */
function parseJobId(params: unknown): string {
  const parsed = uuidParamSchema.safeParse(params);
  if (!parsed.success) throw new NotFoundError('Job not found');
  return parsed.data.id;
}

/** Unauthenticated, candidate-facing routes. */
export function publicRouter({ jobs, apply, status, rateLimits }: PublicRouterDeps): Router {
  const router = Router();

  router.get('/jobs', async (req, res) => {
    res.json(await jobs.listPublic(paginationQuerySchema.parse(req.query)));
  });

  router.get('/jobs/:id', async (req, res) => {
    res.json(await jobs.getPublic(parseJobId(req.params)));
  });

  router.post('/jobs/:id/apply', rateLimits.apply, resumeUpload(), async (req, res) => {
    const jobId = parseJobId(req.params);
    const fields = applyFieldsSchema.parse(req.body);
    const applicationId = await apply.apply({ jobId, ...fields, file: req.file });
    const body: ApplyResponse = { applicationId };
    res.status(201).json(body);
  });

  // POST (not GET) so the email never appears in URLs, proxies or access logs.
  router.post('/applications/status', rateLimits.status, async (req, res) => {
    const parsed = statusLookupSchema.safeParse(req.body);
    if (!parsed.success) throw new NotFoundError(STATUS_NOT_FOUND);
    res.json(await status.lookup(parsed.data));
  });

  return router;
}
