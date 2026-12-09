import { z } from 'zod';

/** Mirrors `WorkType` in the frontend's `types/work.types.ts`. */
export const WORK_TYPES = [
  'poetry', 'screenplay', 'playlet', 'long_work', 'short_story', 'artwork',
] as const;

export type WorkType = (typeof WORK_TYPES)[number];

/** The Muse helps before there is anything on the page; The Spark reads it. */
export const AI_MODES = ['muse', 'spark'] as const;

export type AiMode = (typeof AI_MODES)[number];

/** The one kind of Spark help that returns lines of writing, three at most. */
export const NEXT_LINE = 'Next line';

/** Matches the app's `recentWriting`. Roughly 1,400 words. */
export const MAX_EXCERPT_CHARS = 8_000;

export const generatePromptSchema = z.object({
  workType: z.enum(WORK_TYPES, {
    errorMap: () => ({ message: `workType must be one of: ${WORK_TYPES.join(', ')}` }),
  }),
  // Defaulted so an app built before The Spark keeps working.
  mode:   z.enum(AI_MODES).default('muse'),
  /** The chip tapped: a Muse topic ("Imagery") or a kind of Spark help. */
  topic:  z.string().trim().min(1, 'topic is required').max(40),
  // The writer's idea (Muse) or what they are stuck on (Spark, optional). Capped
  // to match the modal's `maxLength={100}`. The caps are what bound the cost of
  // a request, so they belong on the server, not only in the textarea.
  prompt:  z.string().trim().max(100).default(''),
  /** The latest part of the work, for The Spark. Sent to the model, never stored. */
  excerpt: z.string().trim().max(MAX_EXCERPT_CHARS).default(''),
}).superRefine(({ mode, workType, prompt, excerpt }, ctx) => {
  const refuse = (message: string) => ctx.addIssue({ code: z.ZodIssueCode.custom, message });

  if (mode === 'muse' && !prompt) refuse('prompt is required');
  if (mode === 'spark' && workType === 'artwork') refuse('The Spark is for written work');
  if (mode === 'spark' && !excerpt) refuse('Write something first, then ask The Spark');
});

export type GeneratePromptInput = z.infer<typeof generatePromptSchema>;

export const listPromptsSchema = z.object({
  workType: z.enum(WORK_TYPES).optional(),
  limit:    z.coerce.number().int().min(1).max(50).default(10),
});

export type ListPromptsInput = z.infer<typeof listPromptsSchema>;
