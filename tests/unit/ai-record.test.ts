import { generatePrompt } from '../../src/controllers/ai.controller';
import { generateCreativePrompt } from '../../src/services/ai/openai.service';
import { createDoc } from '../../src/services/firebase/firestore.service';

jest.mock('../../src/services/ai/openai.service', () => ({ generateCreativePrompt: jest.fn() }));
jest.mock('../../src/services/premium/promptQuota', () => ({
  reservePrompt: jest.fn(async () => async () => {}),
}));
jest.mock('../../src/services/firebase/firestore.service', () => ({
  createDoc: jest.fn(async () => 'p1'),
  Collections: { PROMPTS: 'Prompts' },
}));

describe('what is kept from a Spark request', () => {
  it('sends the writing to the model but never stores it', async () => {
    jest.mocked(generateCreativePrompt).mockResolvedValue('1. One.');
    const body = {
      workType: 'short_story', mode: 'spark', topic: 'Next line',
      prompt: '', excerpt: 'My unpublished page.',
    };
    const res = { status: jest.fn().mockReturnThis(), json: jest.fn() };
    const next = jest.fn();

    await generatePrompt({ uid: 'u1', body } as never, res as never, next);

    expect(next).not.toHaveBeenCalled();
    expect(generateCreativePrompt).toHaveBeenCalledWith(body);
    expect(JSON.stringify(jest.mocked(createDoc).mock.calls)).not.toContain('unpublished page');
    expect(JSON.stringify(res.json.mock.calls)).not.toContain('unpublished page');
  });
});
