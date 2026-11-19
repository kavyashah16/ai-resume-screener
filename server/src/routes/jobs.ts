import {
  createJobSchema,
  listJobsQuerySchema,
  updateJobSchema,
  uuidParamSchema,
} from '@screener/shared';
import { Router } from 'express';
import { getUserId } from '../middleware/auth.js';
import type { JobsService } from '../services/jobs-service.js';

/** Recruiter job routes. Mount behind requireAuth. */
export function jobsRouter(jobs: JobsService): Router {
  const router = Router();

  router.get('/', async (req, res) => {
    res.json(await jobs.list(getUserId(req), listJobsQuerySchema.parse(req.query)));
  });

  router.post('/', async (req, res) => {
    res.status(201).json(await jobs.create(getUserId(req), createJobSchema.parse(req.body)));
  });

  router.get('/:id', async (req, res) => {
    const { id } = uuidParamSchema.parse(req.params);
    res.json(await jobs.get(id, getUserId(req)));
  });

  router.patch('/:id', async (req, res) => {
    const { id } = uuidParamSchema.parse(req.params);
    res.json(await jobs.update(id, getUserId(req), updateJobSchema.parse(req.body)));
  });

  router.delete('/:id', async (req, res) => {
    const { id } = uuidParamSchema.parse(req.params);
    await jobs.delete(id, getUserId(req));
    res.status(204).end();
  });

  return router;
}
