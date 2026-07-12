import request from 'supertest';
import app from '../../src/app';

describe('Community API', () => {
  it('GET /api/community/groups returns 200', async () => {
    const res = await request(app).get('/api/community/groups');
    expect(res.status).toBe(200);
    expect(Array.isArray(res.body.data)).toBe(true);
  });

  it('POST /api/community/posts requires auth', async () => {
    const res = await request(app)
      .post('/api/community/posts')
      .send({ content: 'Hello world' });
    expect(res.status).toBe(401);
  });
});
