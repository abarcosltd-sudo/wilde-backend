import { initiatePaymentSchema } from '@/models/payment.model';
import {
  assertCanUseTestPayments, canUseTestPayments, testTransaction,
} from '@/services/payment/test.service';

const original = process.env.TEST_PAYMENT_USER_IDS;
afterAll(() => { process.env.TEST_PAYMENT_USER_IDS = original; });

describe('who may use test payments', () => {
  // It hands out real Premium for nothing, so "not configured" must mean "off".
  it('is nobody when the setting is missing or empty', () => {
    delete process.env.TEST_PAYMENT_USER_IDS;
    expect(canUseTestPayments('qa-user')).toBe(false);

    process.env.TEST_PAYMENT_USER_IDS = '';
    expect(canUseTestPayments('qa-user')).toBe(false);
    expect(canUseTestPayments('')).toBe(false);
    expect(canUseTestPayments(undefined)).toBe(false);
  });

  it('is only the listed accounts', () => {
    process.env.TEST_PAYMENT_USER_IDS = 'qa-user, second-tester';

    expect(canUseTestPayments('qa-user')).toBe(true);
    expect(canUseTestPayments('second-tester')).toBe(true);
    expect(canUseTestPayments('someone-else')).toBe(false);
    expect(canUseTestPayments('qa')).toBe(false);
    expect(() => assertCanUseTestPayments('someone-else')).toThrow('not available');
  });
});

describe('testTransaction', () => {
  const order = { paymentRef: 'wilde_ref', amount: 99_000, currency: 'NGN' };

  it.each([
    ['success', 'success'],
    ['declined', 'failed'],
    ['pending', 'pending'],
  ] as const)('reports a %s outcome as %s', (testOutcome, status) => {
    expect(testTransaction({ ...order, testOutcome }))
      .toEqual({ status, reference: 'wilde_ref', amount: 99_000, currency: 'NGN' });
  });
});

describe('initiating a test payment', () => {
  it('accepts the test provider with a chosen outcome', () => {
    const parsed = initiatePaymentSchema.parse({
      kind: 'premium', plan: 'yearly', provider: 'test', testOutcome: 'declined',
    });
    expect(parsed).toMatchObject({ provider: 'test', testOutcome: 'declined' });
  });

  it('rejects an outcome it does not know', () => {
    expect(initiatePaymentSchema.safeParse({
      kind: 'premium', plan: 'yearly', provider: 'test', testOutcome: 'free',
    }).success).toBe(false);
  });
});
