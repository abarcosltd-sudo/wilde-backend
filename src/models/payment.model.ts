import { z } from 'zod';

/** What is being bought. The price of each is resolved server-side. */
export const PURCHASE_KINDS = ['work', 'listing', 'premium'] as const;
export type PurchaseKind = (typeof PURCHASE_KINDS)[number];

/**
 * `stripe` was previously accepted here with no service behind it, so choosing
 * it produced a 500. Add it back only alongside an implementation.
 */
export const PAYMENT_PROVIDERS = ['paystack', 'flutterwave', 'test'] as const;
export type PaymentProvider = (typeof PAYMENT_PROVIDERS)[number];

/** What a `test` payment should do. Only listed tester accounts can use it. */
export const TEST_OUTCOMES = ['success', 'declined', 'pending'] as const;
export type TestOutcome = (typeof TEST_OUTCOMES)[number];

export const PREMIUM_PLANS = ['monthly', 'yearly'] as const;
export type PremiumPlan = (typeof PREMIUM_PLANS)[number];

export const CURRENCIES = ['NGN', 'USD'] as const;
export type Currency = (typeof CURRENCIES)[number];

/**
 * Deliberately carries no `amount` and no `email`.
 *
 * The old schema took both from the caller, so anyone could post `amount: 1`
 * against a ₦5,000 work. The price is now read from the Work / listing
 * document, and the email from the verified Firebase token.
 */
export const initiatePaymentSchema = z.object({
  kind:     z.enum(PURCHASE_KINDS),
  targetId: z.string().trim().min(1).optional(),
  provider: z.enum(PAYMENT_PROVIDERS).default('paystack'),
  /** Premium only. Required rather than defaulted: it decides what is charged. */
  plan:     z.enum(PREMIUM_PLANS).optional(),
  /** Ignored unless the provider is `test`. */
  testOutcome: z.enum(TEST_OUTCOMES).optional(),
}).refine(
  input => input.kind === 'premium' || !!input.targetId,
  { message: 'targetId is required when buying a work or a listing', path: ['targetId'] },
).refine(
  input => input.kind !== 'premium' || !!input.plan,
  { message: 'plan must be monthly or yearly when buying Premium', path: ['plan'] },
);

export type InitiatePaymentInput = z.infer<typeof initiatePaymentSchema>;
