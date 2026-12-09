import crypto from 'crypto';
import request from 'supertest';
import app from '../../src/app';
import { initiatePaymentSchema } from '../../src/models/payment.model';
import { verifyWebhookSignature, toMinorUnits } from '../../src/services/payment/paystack.service';

const SECRET = 'sk_test_dummy';

describe('Payments API', () => {
  beforeAll(() => { process.env.PAYSTACK_SECRET_KEY = SECRET; });

  it('POST /api/payments/initiate requires auth', async () => {
    const res = await request(app)
      .post('/api/payments/initiate')
      .send({ kind: 'work', targetId: 'work123' });
    expect(res.status).toBe(401);
  });

  it('GET /api/payments/pricing/premium requires auth', async () => {
    const res = await request(app).get('/api/payments/pricing/premium');
    expect(res.status).toBe(401);
  });

  // Webhooks carry no Firebase token — the signature is the only gate, so an
  // unsigned request must never reach fulfilment.
  it('rejects an unsigned Paystack webhook', async () => {
    const res = await request(app)
      .post('/api/payments/webhook/paystack')
      .set('Content-Type', 'application/json')
      .send({ event: 'charge.success', data: { reference: 'wilde_abc' } });
    expect(res.status).toBe(401);
  });

  it('rejects a Paystack webhook signed with the wrong key', async () => {
    const body = JSON.stringify({ event: 'charge.success', data: { reference: 'wilde_abc' } });
    const forged = crypto.createHmac('sha512', 'not-the-secret').update(body).digest('hex');

    const res = await request(app)
      .post('/api/payments/webhook/paystack')
      .set('Content-Type', 'application/json')
      .set('x-paystack-signature', forged)
      .send(body);
    expect(res.status).toBe(401);
  });
});

describe('paystack webhook signature', () => {
  const body = Buffer.from(JSON.stringify({ data: { reference: 'wilde_abc' } }));
  const sign = (buf: Buffer, key = SECRET) =>
    crypto.createHmac('sha512', key).update(buf).digest('hex');

  beforeAll(() => { process.env.PAYSTACK_SECRET_KEY = SECRET; });

  it('accepts a correctly signed body', () => {
    expect(verifyWebhookSignature(body, sign(body))).toBe(true);
  });

  it('rejects a tampered body', () => {
    const signature = sign(body);
    const tampered = Buffer.from(JSON.stringify({ data: { reference: 'wilde_other' } }));
    expect(verifyWebhookSignature(tampered, signature)).toBe(false);
  });

  it('rejects a missing signature', () => {
    expect(verifyWebhookSignature(body, undefined)).toBe(false);
  });

  // timingSafeEqual throws on a length mismatch; that must read as "no match",
  // not as a crash.
  it('rejects a signature of the wrong length without throwing', () => {
    expect(() => verifyWebhookSignature(body, 'short')).not.toThrow();
    expect(verifyWebhookSignature(body, 'short')).toBe(false);
  });
});

describe('initiatePaymentSchema', () => {
  // The whole point of the rewrite: the client says what it is buying, never
  // what it costs.
  it('ignores a client-supplied amount', () => {
    const parsed = initiatePaymentSchema.parse({
      kind: 'work', targetId: 'work123', provider: 'paystack', amount: 1,
    } as Record<string, unknown>);
    expect(parsed).not.toHaveProperty('amount');
  });

  it('requires targetId for a work purchase', () => {
    expect(initiatePaymentSchema.safeParse({ kind: 'work' }).success).toBe(false);
  });

  it('does not require targetId for premium', () => {
    expect(initiatePaymentSchema.safeParse({ kind: 'premium', plan: 'monthly' }).success).toBe(true);
  });

  it('requires a plan for premium', () => {
    expect(initiatePaymentSchema.safeParse({ kind: 'premium' }).success).toBe(false);
  });

  it('defaults the provider to paystack', () => {
    expect(initiatePaymentSchema.parse({ kind: 'premium', plan: 'yearly' }).provider).toBe('paystack');
  });

  // Was accepted before with no service behind it, so picking it produced a 500.
  it('rejects stripe, which has no implementation', () => {
    expect(initiatePaymentSchema.safeParse({ kind: 'premium', plan: 'monthly', provider: 'stripe' }).success).toBe(false);
  });
});

describe('toMinorUnits', () => {
  it('converts naira to kobo', () => {
    expect(toMinorUnits(2999, 'NGN')).toBe(299900);
  });

  it('rounds rather than truncating fractional amounts', () => {
    expect(toMinorUnits(10.555, 'USD')).toBe(1056);
  });
});
