import { z } from 'zod';

export const dependencyStatusSchema = z.enum(['ok', 'error']);

export const healthResponseSchema = z.object({
  status: z.enum(['ok', 'degraded']),
  checks: z.record(z.string(), dependencyStatusSchema),
  uptimeSeconds: z.number(),
});
export type HealthResponse = z.infer<typeof healthResponseSchema>;
