import { Router } from 'express';
import { runHealthChecks, type HealthChecks } from '../services/health-service.js';

export function healthRouter(checks: HealthChecks): Router {
  const router = Router();
  router.get('/', async (_req, res) => {
    const result = await runHealthChecks(checks);
    res.status(result.status === 'ok' ? 200 : 503).json(result);
  });
  return router;
}
