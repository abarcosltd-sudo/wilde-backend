import { z } from 'zod';

export const updateUserSchema = z.object({
  displayName: z.string().min(2).max(60).optional(),
  bio:         z.string().max(500).optional(),
  photoURL:    z.string().url().optional(),
  roles:       z.array(z.enum(['writer','screenwriter','playwright','painter','designer','musician','other'])).optional(),
});

export type UpdateUserInput = z.infer<typeof updateUserSchema>;
