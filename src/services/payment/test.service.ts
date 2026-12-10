import { AppError } from '@/middleware/errorHandler';
import { TestOutcome } from '@/models/payment.model';
import { ProviderTransaction } from './paystack.service';

/**
 * A pretend payment provider, for trying checkout from end to end without money.
 *
 * It grants real access, so it is open only to the accounts listed in
 * `TEST_PAYMENT_USER_IDS` (Firebase user ids, comma-separated) and closed to
 * everyone while that is empty. User ids rather than emails: anyone can sign up
 * with an email address they don't own.
 */
export const canUseTestPayments = (uid: string | undefined) =>
  !!uid && (process.env.TEST_PAYMENT_USER_IDS ?? '')
    .split(',')
    .map(id => id.trim())
    .includes(uid);

export const assertCanUseTestPayments = (uid: string | undefined) => {
  if (!canUseTestPayments(uid)) {
    throw new AppError('Test payments are not available on this account', 403, 'TEST_PAYMENTS_DISABLED');
  }
};

const STATUS: Record<TestOutcome, ProviderTransaction['status']> = {
  success:  'success',
  declined: 'failed',
  pending:  'pending',
};

/** What a real provider would report for this order, given the chosen outcome. */
export const testTransaction = (order: {
  paymentRef: string; amount: number; currency: string; testOutcome?: TestOutcome;
}): ProviderTransaction => ({
  status:    STATUS[order.testOutcome ?? 'success'],
  reference: order.paymentRef,
  amount:    Number(order.amount),
  currency:  order.currency,
});
