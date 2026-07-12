import OpenAI from 'openai';

const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });

export interface GeneratePromptInput {
  category: string;
  userPrompt: string;
  userId: string;
}

export const generateCreativePrompt = async ({ category, userPrompt }: GeneratePromptInput) => {
  const systemPrompt = `You are WILDE AI, a creative writing assistant for African and global creatives.
Generate a compelling ${category.toLowerCase()} prompt or continuation based on the user's input.
Be vivid, culturally aware, and inspiring. Keep the output under 150 words.`;

  const completion = await openai.chat.completions.create({
    model: 'gpt-4o-mini',
    messages: [
      { role: 'system', content: systemPrompt },
      { role: 'user',   content: userPrompt },
    ],
    max_tokens: 200,
    temperature: 0.85,
  });

  return completion.choices[0]?.message.content ?? '';
};
