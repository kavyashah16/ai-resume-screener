import { listApplicationsQuerySchema, reviewUpdateSchema, uuidParamSchema } from '@screener/shared';
import { Router } from 'express';
import { getUserId } from '../middleware/auth.js';
import type { ApplicationsService } from '../services/applications-service.js';

/** GET /jobs/:id/applications. Mount on /api/jobs behind requireAuth. */
export function jobApplicationsRouter(applications: ApplicationsService): Router {
  const router = Router();
  router.get('/:id/applications', async (req, res) => {
    const { id } = uuidParamSchema.parse(req.params);
    const query = listApplicationsQuerySchema.parse(req.query);
    res.json(await applications.listForJob(id, getUserId(req), query));
  });
  return router;
}

/** /applications/:id/... Mount on /api/applications behind requireAuth. */
export function applicationsRouter(applications: ApplicationsService): Router {
  const router = Router();

  router.get('/:id', async (req, res) => {
    const { id } = uuidParamSchema.parse(req.params);
    res.json(await applications.getDetail(id, getUserId(req)));
  });

  router.patch('/:id/review', async (req, res) => {
    const { id } = uuidParamSchema.parse(req.params);
    res.json(await applications.review(id, getUserId(req), reviewUpdateSchema.parse(req.body)));
  });

  router.post('/:id/retry', async (req, res) => {
    const { id } = uuidParamSchema.parse(req.params);
    res.status(202).json(await applications.retry(id, getUserId(req)));
  });

  router.get('/:id/resume', async (req, res) => {
    const { id } = uuidParamSchema.parse(req.params);
    const file = await applications.getResume(id, getUserId(req));
    res.setHeader('Content-Type', file.mimeType);
    res.setHeader('Cache-Control', 'private, no-store');
    // attachment() encodes non-ASCII filenames safely (RFC 6266 filename*).
    res.attachment(file.filename);
    res.send(file.data);
  });

  return router;
}
