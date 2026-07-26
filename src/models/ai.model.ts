import { z } from 'zod';

/** Mirrors `WorkType` in the frontend's `types/work.types.ts`. */
export const WORK_TYPES = [
  'poetry', 'screenplay', 'playlet', 'long_work', 'short_story', 'artwork',
] as const;

export type WorkType = (typeof WORK_TYPES)[number];

export const generatePromptSchema = z.object({
  workType: z.enum(WORK_TYPES, {
    errorMap: () => ({ message: `workType must be one of: ${WORK_TYPES.join(', ')}` }),
  }),
  /** A topic chip from the prompt modal, e.g. "Imagery", "Chapter Hook". */
  topic:  z.string().trim().min(1, 'topic is required').max(40),
  // Capped to match the modal's `maxLength={100}`. The cap is what bounds the
  // cost of a request, so it belongs on the server, not only in the textarea.
  prompt: z.string().trim().min(1, 'prompt is required').max(100),
});

export type GeneratePromptInput = z.infer<typeof generatePromptSchema>;

export const listPromptsSchema = z.object({
  workType: z.enum(WORK_TYPES).optional(),
  limit:    z.coerce.number().int().min(1).max(50).default(10),
});

export type ListPromptsInput = z.infer<typeof listPromptsSchema>;
