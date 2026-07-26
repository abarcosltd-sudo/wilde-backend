import { WorkType } from '@/models/ai.model';

/**
 * `workType` is the kind of thing being written; `topic` is the chip the user
 * tapped in the prompt modal. Both are needed — the old single `category` was
 * interpolated raw, so a `short_story` request literally asked the model for
 * "a compelling short_story prompt".
 *
 * Topic keys mirror `PROMPT_TOPICS` in the frontend's
 * `features/ai-assistant/promptTopics.ts`. An unrecognised topic falls back to
 * a generic hint rather than failing the request.
 */

const WORK_TYPE_LABELS: Record<WorkType, string> = {
  poetry:      'poem',
  screenplay:  'screenplay',
  playlet:     'short stage play',
  long_work:   'long-form work (a novel or serial)',
  short_story: 'short story',
  artwork:     'visual artwork',
};

const TOPIC_HINTS: Record<string, string> = {
  // poetry
  Imagery:   'Work in concrete, sensory images. Prefer the specific object over the abstract noun.',
  Emotion:   'Convey the feeling through action and image; never name it flatly.',
  Metaphor:  'Build on one central metaphor and sustain it — do not pile up mixed figures.',
  Form:      'Propose a form (free verse, sonnet, villanelle, call-and-response) and say why it suits the subject.',
  Rhythm:    'Attend to line breaks, stress and breath. The shape on the page is part of the meaning.',

  // screenplay / playlet
  Scene:             'Establish place, time, and who wants what. Enter late, leave early.',
  Dialogue:          'Reveal character and advance the scene at once. Favour subtext over statement.',
  'Stage Direction': 'Describe only what an audience sees and hears, and only what real bodies can do on a real stage.',
  Conflict:          'Give both sides a defensible want. A one-sided conflict has no scene in it.',
  Twist:             'Recontextualise what came before. Play fair: the turn must be seeded, not merely surprising.',

  // narrative
  Character:       'Sketch the character physically, emotionally and motivationally in 3-4 sentences. Give them one contradiction.',
  Plot:            'Outline a three-act shape with a genuine turn at the midpoint.',
  World:           'Establish the rules and texture. Show what is ordinary here that would be strange elsewhere.',
  'Chapter Hook':  'End on a reversal or an unanswered question that makes the next chapter unskippable.',
  Story:           'Focus on conflict, character and setting together.',

  // artwork
  Concept:     'Name the single idea the image has to carry, then describe how it is made visible.',
  Mood:        'Set the emotional temperature through light, weather and palette.',
  Composition: 'Address framing, focal point, negative space, and how the eye travels the frame.',
  Color:       'Specify a palette with named hues and describe how they relate — dominant, accent, and what they do to each other.',
};

const DEFAULT_HINT = 'Respond directly to what the user asked for, in service of the work.';

const PROSE_DIRECTION = `
Write the passage or prompt itself — not advice about writing it, and no preamble
such as "Here is a...". Do not use headings or bullet points.`.trim();

const ARTWORK_DIRECTION = `
Write a visual brief the artist can work from: subject, composition, palette,
light and mood. Describe the image, do not narrate a story. No preamble, no
headings, no bullet points.`.trim();

export const buildSystemPrompt = (workType: WorkType, topic: string) => {
  const label     = WORK_TYPE_LABELS[workType];
  const hint      = TOPIC_HINTS[topic] ?? DEFAULT_HINT;
  const direction = workType === 'artwork' ? ARTWORK_DIRECTION : PROSE_DIRECTION;

  return `
You are WILDE AI, a creative writing assistant built for African and global creatives.

The user is working on a ${label} and wants help with: ${topic}.
${hint}

Be vivid, specific and culturally aware. Where the user's input carries a
cultural setting, stay inside it rather than defaulting to a Western frame —
and do not add cultural signifiers they did not ask for.

${direction}

Keep the response under 150 words.`.trim();
};
