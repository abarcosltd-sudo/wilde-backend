import OpenAI from 'openai';
import { buildSystemPrompt, buildUserMessage, keepThreeOptions } from './prompt.templates';
import { GeneratePromptInput, NEXT_LINE } from '@/models/ai.model';
import { AppError } from '@/middleware/errorHandler';
import { logger } from '@/config/logger';

let client: OpenAI | null = null;

/**
 * Constructed on first use, not at import time: the SDK throws when
 * `OPENAI_API_KEY` is unset, which previously took down the whole app — and
 * every test that imports it — on a missing key for an unrelated route.
 */
const getClient = () => {
  if (client) return client;
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) {
    throw new AppError('AI is not configured on this server', 503, 'AI_UNAVAILABLE');
  }
  client = new OpenAI({ apiKey, timeout: 40_000, maxRetries: 1 });
  return client;
};

/**
 * Turns SDK failures into something the client can act on. Everything used to
 * collapse into an opaque 500, so a missing API key and a busy model looked
 * identical from the frontend.
 */
const toAppError = (err: unknown): AppError => {
  if (err instanceof AppError) return err;

  // Checked before APIError, which it extends.
  if (err instanceof OpenAI.APIConnectionTimeoutError) {
    return new AppError('The AI took too long to respond — try again', 504, 'AI_TIMEOUT');
  }

  if (err instanceof OpenAI.APIError) {
    // Ours to fix, not the caller's — never leak the reason downstream.
    if (err.status === 401 || err.status === 403) {
      logger.error(`OpenAI rejected our credentials: ${err.message}`);
      return new AppError('AI is not configured on this server', 503, 'AI_UNAVAILABLE');
    }
    if (err.code === 'insufficient_quota') {
      logger.error('OpenAI quota exhausted');
      return new AppError('AI is temporarily unavailable', 503, 'AI_UNAVAILABLE');
    }
    if (err.status === 429) {
      return new AppError('The AI is busy right now — try again in a moment', 429, 'AI_BUSY');
    }
    if (err.status === 400) {
      return new AppError("That prompt couldn't be processed. Try rewording it.", 422, 'AI_REJECTED');
    }
  }

  logger.error(`AI generation failed: ${(err as Error).message}`);
  return new AppError('AI generation failed', 502, 'AI_FAILED');
};

export const generateCreativePrompt = async (
  input: GeneratePromptInput
): Promise<string> => {
  const { workType, topic, mode } = input;
  const isNextLine = mode === 'spark' && topic === NEXT_LINE;
  try {
    const completion = await getClient().chat.completions.create({
      model: process.env.OPENAI_MODEL ?? 'gpt-4o-mini',
      messages: [
        { role: 'system', content: buildSystemPrompt(workType, topic, mode) },
        { role: 'user',   content: buildUserMessage(input) },
      ],
      // Three single lines need far less, and a tight cap stops it running on.
      max_tokens: isNextLine ? 160 : 300,
      temperature: 0.85,
    });

    const output = completion.choices[0]?.message.content?.trim();
    // A refusal or a stop-sequence collapse can return an empty string; saving
    // it would put a blank card in the user's history.
    if (!output) {
      throw new AppError('The AI returned an empty response — try again', 502, 'AI_EMPTY');
    }
    return isNextLine ? keepThreeOptions(output) : output;
  } catch (err) {
    throw toAppError(err);
  }
};
