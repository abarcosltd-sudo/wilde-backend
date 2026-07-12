import request from 'supertest';
import app from '../../src/app';

describe('Works API', () => {
  it('GET /api/works returns 200', async () => {
    const res = await request(app).get('/api/works');
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
  });

  it('GET /api/health returns ok', async () => {
    const res = await request(app).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('ok');
  });
});
