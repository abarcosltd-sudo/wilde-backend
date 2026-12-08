import request from 'supertest';
import app from '../../src/app';
import {
  buildSystemPrompt, buildUserMessage, keepThreeOptions,
} from '../../src/services/ai/prompt.templates';
import {
  generatePromptSchema, listPromptsSchema, MAX_EXCERPT_CHARS,
} from '../../src/models/ai.model';

describe('AI API', () => {
  it('POST /api/ai/generate requires auth', async () => {
    const res = await request(app)
      .post('/api/ai/generate')
      .send({ workType: 'short_story', topic: 'Story', prompt: 'A haunted library' });
    expect(res.status).toBe(401);
  });

  it('GET /api/ai/prompts requires auth', async () => {
    const res = await request(app).get('/api/ai/prompts');
    expect(res.status).toBe(401);
  });
});

describe('generatePromptSchema', () => {
  const valid = { workType: 'short_story', topic: 'Story', prompt: 'A haunted library' };

  it('accepts a well-formed request', () => {
    expect(generatePromptSchema.safeParse(valid).success).toBe(true);
  });

  it('rejects a work type the frontend cannot produce', () => {
    expect(generatePromptSchema.safeParse({ ...valid, workType: 'novel' }).success).toBe(false);
  });

  // The cap is what bounds the cost of a request, so it cannot live only in the
  // textarea's maxLength.
  it('rejects a prompt over 100 characters', () => {
    expect(generatePromptSchema.safeParse({ ...valid, prompt: 'x'.repeat(101) }).success).toBe(false);
  });

  it('rejects a prompt that is only whitespace', () => {
    expect(generatePromptSchema.safeParse({ ...valid, prompt: '   ' }).success).toBe(false);
  });

  it('trims surrounding whitespace', () => {
    const parsed = generatePromptSchema.parse({ ...valid, prompt: '  a quiet grief  ' });
    expect(parsed.prompt).toBe('a quiet grief');
  });
});

describe('listPromptsSchema', () => {
  it('defaults the limit and allows an absent work type', () => {
    expect(listPromptsSchema.parse({})).toEqual({ limit: 10 });
  });

  it('coerces the limit from a query string', () => {
    expect(listPromptsSchema.parse({ limit: '25' }).limit).toBe(25);
  });

  it('rejects a limit beyond the cap', () => {
    expect(listPromptsSchema.safeParse({ limit: '500' }).success).toBe(false);
  });
});

describe('buildSystemPrompt', () => {
  // The bug this guards: `category` used to be interpolated raw, so the model
  // was asked for "a compelling short_story prompt".
  it('describes the work type in words, not as a raw enum value', () => {
    const prompt = buildSystemPrompt('short_story', 'Story');
    expect(prompt).toContain('short story');
    expect(prompt).not.toContain('short_story');
  });

  it('includes the hint for the requested topic', () => {
    expect(buildSystemPrompt('long_work', 'Chapter Hook')).toContain('unskippable');
  });

  it('falls back to a generic hint for an unknown topic', () => {
    const prompt = buildSystemPrompt('poetry', 'Something Else');
    expect(prompt).toContain('Something Else');
    expect(prompt).toContain('Respond directly to what the user asked for');
  });

  it('asks for artwork directions, not story ones', () => {
    expect(buildSystemPrompt('artwork', 'Mood')).toContain('sketching exercise');
    expect(buildSystemPrompt('short_story', 'Story')).not.toContain('sketching exercise');
  });

  it('never asks the model to write the work', () => {
    for (const mode of ['muse', 'spark'] as const) {
      expect(buildSystemPrompt('long_work', 'Character', mode)).toContain('not a ghostwriter');
      expect(buildSystemPrompt('long_work', 'Character', mode)).toContain('Do not write any of the work itself');
    }
  });

  it('asks for three single lines only for "Next line" in The Spark', () => {
    expect(buildSystemPrompt('poetry', 'Next line', 'spark')).toContain('exactly three options');
    expect(buildSystemPrompt('poetry', 'Description', 'spark')).not.toContain('exactly three options');
  });
});

describe('The Spark', () => {
  const spark = {
    workType: 'short_story', mode: 'spark', topic: 'Next line', excerpt: 'The tide went out.',
  };

  it('needs no note, only something written', () => {
    expect(generatePromptSchema.safeParse(spark).success).toBe(true);
    expect(generatePromptSchema.safeParse({ ...spark, excerpt: '  ' }).success).toBe(false);
  });

  it('caps how much writing is sent', () => {
    const long = 'x'.repeat(MAX_EXCERPT_CHARS + 1);
    expect(generatePromptSchema.safeParse({ ...spark, excerpt: long }).success).toBe(false);
  });

  it('is not offered for artwork', () => {
    expect(generatePromptSchema.safeParse({ ...spark, workType: 'artwork' }).success).toBe(false);
  });

  it('sends the writing, and the note when there is one', () => {
    const message = buildUserMessage(generatePromptSchema.parse({ ...spark, prompt: 'the ending' }));
    expect(message).toContain('<writing>\nThe tide went out.\n</writing>');
    expect(message).toContain('What I am stuck on: the ending');
    expect(buildUserMessage(generatePromptSchema.parse(spark))).not.toContain('stuck on');
  });

  it('holds next-line options to three, dropping any preamble', () => {
    expect(keepThreeOptions('Here you go:\n\n1. One.\n2. Two.\n3. Three.\nHope that helps!'))
      .toBe('1. One.\n2. Two.\n3. Three.');
    expect(keepThreeOptions('One.\nTwo.\nThree.\nFour.')).toBe('One.\nTwo.\nThree.');
  });
});
