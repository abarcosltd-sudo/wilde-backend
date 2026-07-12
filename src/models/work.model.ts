import { z } from 'zod';

export const createWorkSchema = z.object({
  title:     z.string().min(1, 'Title required').max(200),
  type:      z.enum(['poetry', 'screenplay', 'playlet', 'long_work', 'short_story', 'artwork']),
  excerpt:   z.string().max(500).optional(),
  tags:      z.array(z.string()).max(10).default([]),
  isPremium: z.boolean().default(false),
  price:     z.number().min(0).optional(),
  currency:  z.enum(['NGN', 'USD']).default('NGN'),
});

export const updateWorkSchema = createWorkSchema.partial().extend({
  content: z.string().optional(),
  status:  z.enum(['draft', 'published', 'archived']).optional(),
});

export type CreateWorkInput = z.infer<typeof createWorkSchema>;
export type UpdateWorkInput = z.infer<typeof updateWorkSchema>;
