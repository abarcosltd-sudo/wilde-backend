import request from 'supertest';
import app from '../../src/app';

describe('Payments API', () => {
  it('POST /api/payments/initiate requires auth', async () => {
    const res = await request(app)
      .post('/api/payments/initiate')
      .send({ orderId: 'order123', amount: 5000, email: 'test@test.com' });
    expect(res.status).toBe(401);
  });
});
