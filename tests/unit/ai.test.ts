import request from 'supertest';
import app from '../../src/app';

describe('AI API', () => {
  it('POST /api/ai/generate requires auth', async () => {
    const res = await request(app)
      .post('/api/ai/generate')
      .send({ category: 'Story', prompt: 'A haunted library' });
    expect(res.status).toBe(401);
  });
});
