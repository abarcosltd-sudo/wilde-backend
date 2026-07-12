import { z } from 'zod';

export const createJobSchema = z.object({
  title:       z.string().min(5).max(120),
  description: z.string().min(20).max(2000),
  neededRole:  z.string().min(2).max(60),
  budget:      z.number().min(1000),
  currency:    z.enum(['NGN', 'USD']).default('NGN'),
  deadline:    z.string().datetime().optional(),
});

export type CreateJobInput = z.infer<typeof createJobSchema>;
