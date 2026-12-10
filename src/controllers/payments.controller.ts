import { Request, Response, NextFunction } from 'express';
import crypto from 'crypto';
import admin from 'firebase-admin';
import { AuthRequest } from '@/middleware/authMiddleware';
import { AppError } from '@/middleware/errorHandler';
import { logger } from '@/config/logger';
import { adminAuth, adminDb } from '@/config/firebase';
import { Collections } from '@/services/firebase/firestore.service';
import { InitiatePaymentInput, PaymentProvider } from '@/models/payment.model';
import { premiumPlans, resolvePurchase } from '@/services/payment/pricing.service';
import {
  FREE_PROMPTS_PER_DAY, FREE_WORDS_PER_WORK, premiumLimitsEnabled, promptsPerHour,
} from '@/services/premium/premium';
import * as paystack from '@/services/payment/paystack.service';
import * as flutterwave from '@/services/payment/flutterwave.service';
import {
  assertCanUseTestPayments, canUseTestPayments, testTransaction,
} from '@/services/payment/test.service';
import { fulfilOrder } from '@/services/payment/fulfilment.service';
import { sendSuccess } from '@/utils/response';

const callbackUrl = () => {
  const url = process.env.PAYMENT_CALLBACK_URL;
  if (!url) throw new AppError('Payments are not configured on this server', 503, 'PAYMENTS_UNAVAILABLE');
  return url;
};

/** The providers that take real money, and so send webhooks. */
type LiveProvider = Exclude<PaymentProvider, 'test'>;

const verifyWithProvider = (provider: LiveProvider, reference: string) =>
  provider === 'flutterwave'
    ? flutterwave.verifyTransaction(reference)
    : paystack.verifyTransaction(reference);

/**
 * Creates the order and hands back a provider checkout URL.
 *
 * The order is created here rather than by the client: it is what unlocks
 * paywalled content and qualifies a buyer to leave a review, so it has to
 * originate somewhere the amount and the buyer cannot be forged.
 */
export const initiatePayment = async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const { kind, targetId, provider, plan, testOutcome } = req.body as InitiatePaymentInput;
    const buyerId = req.uid!;
    const isTest = provider === 'test';
    // Before anything is written.
    if (isTest) assertCanUseTestPayments(buyerId);

    // From the verified token, never from the request body.
    const authUser = await adminAuth().getUser(buyerId);
    if (!authUser.email) {
      throw new AppError('Your account has no email address to bill', 422, 'NO_EMAIL');
    }

    const purchase = await resolvePurchase(kind, targetId, buyerId, plan);
    const reference = `wilde_${crypto.randomUUID()}`;

    const orderRef = await adminDb().collection(Collections.ORDERS).add({
      buyerId,
      sellerId:    purchase.sellerId,
      kind:        purchase.kind,
      workId:      purchase.kind === 'work'    ? purchase.targetId : null,
      listingId:   purchase.kind === 'listing' ? purchase.targetId : null,
      plan:        purchase.plan ?? null,
      amount:      purchase.amount,
      currency:    purchase.currency,
      description: isTest ? `Test: ${purchase.description}` : purchase.description,
      status:      'pending',
      provider,
      paymentRef:  reference,
      // Keeps pretend money out of seller earnings and reporting.
      ...(isTest && { isTest: true, testOutcome: testOutcome ?? 'success' }),
      createdAt:   admin.firestore.FieldValue.serverTimestamp(),
      updatedAt:   admin.firestore.FieldValue.serverTimestamp(),
    });

    await adminDb().collection(Collections.PAYMENTS).add({
      userId: buyerId,
      orderId: orderRef.id,
      provider,
      reference,
      amount: purchase.amount,
      currency: purchase.currency,
      status: 'pending',
      ...(isTest && { isTest: true }),
      createdAt: admin.firestore.FieldValue.serverTimestamp(),
      updatedAt: admin.firestore.FieldValue.serverTimestamp(),
    });

    const metadata = { orderId: orderRef.id, buyerId, kind: purchase.kind };

    // A test payment has no provider page to visit, so the buyer goes straight
    // to the app's own result screen.
    const paymentUrl = isTest
      ? `/app/payment/callback?reference=${reference}`
      : provider === 'flutterwave'
      ? (await flutterwave.createPaymentLink({
          reference,
          amount: purchase.amount,
          currency: purchase.currency,
          customerEmail: authUser.email,
          customerName: authUser.displayName ?? 'WILDE user',
          description: purchase.description,
          callbackUrl: callbackUrl(),
          metadata,
        })).link
      : (await paystack.initializeTransaction({
          email: authUser.email,
          amount: purchase.amount,
          currency: purchase.currency,
          reference,
          callbackUrl: callbackUrl(),
          metadata,
        })).authorization_url;

    sendSuccess(res, { paymentUrl, reference, orderId: orderRef.id, amount: purchase.amount, currency: purchase.currency }, 201);
  } catch (err) { next(err); }
};

/**
 * What Premium costs and what free accounts get, so the app never hardcodes
 * either. Answers everyone, Premium or not: the app needs the limits to apply
 * them, and members need the prices to renew.
 */
export const getPremiumPricing = async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    sendSuccess(res, {
      currency: 'NGN',
      plans: premiumPlans(),
      testPayments: canUseTestPayments(req.uid),
      limits: {
        enabled: premiumLimitsEnabled(),
        freeWordsPerWork: FREE_WORDS_PER_WORK,
        freePromptsPerDay: FREE_PROMPTS_PER_DAY,
        promptsPerHour: promptsPerHour(),
      },
    });
  } catch (err) { next(err); }
};

/**
 * Buyer-triggered verification, run when the provider redirects them back.
 *
 * The webhook is the authoritative path — this exists so the buyer sees a
 * result immediately instead of waiting on an out-of-band callback. Both funnel
 * into the same idempotent fulfilment, so whichever arrives second is a no-op.
 */
export const verifyPayment = async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const { ref } = req.params;

    const snap = await adminDb().collection(Collections.ORDERS)
      .where('paymentRef', '==', ref).limit(1).get();
    if (snap.empty) throw new AppError('Payment reference not found', 404);

    const order = snap.docs[0].data();
    // Previously absent: any signed-in user could verify any reference and
    // settle somebody else's order.
    if (order.buyerId !== req.uid) throw new AppError('Not your payment', 403);

    let tx;
    if (order.provider === 'test') {
      assertCanUseTestPayments(req.uid);
      tx = testTransaction(order as Parameters<typeof testTransaction>[0]);
    } else {
      tx = await verifyWithProvider((order.provider as LiveProvider) ?? 'paystack', ref);
    }
    const result = await fulfilOrder(ref, tx);

    sendSuccess(res, {
      status:  result?.status ?? 'pending',
      orderId: result?.orderId ?? snap.docs[0].id,
      kind:    result?.kind,
      workId:  result?.workId ?? null,
      isTest:  order.isTest === true,
    });
  } catch (err) { next(err); }
};

/**
 * The authoritative settlement path: it arrives whether or not the buyer ever
 * returns to the app. Without it, closing the tab after paying leaves the order
 * pending forever with the money taken.
 *
 * Provider callbacks carry no Firebase token, so these routes are unauthenticated
 * and gated on the signature instead. `req.body` is a raw Buffer here — see the
 * parser mounted ahead of `express.json()` in `app.ts`.
 */
const handleWebhook = (provider: LiveProvider) =>
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const raw = req.body as Buffer;

      const valid = provider === 'flutterwave'
        ? flutterwave.verifyWebhookSignature(req.headers['verif-hash'] as string | undefined)
        : paystack.verifyWebhookSignature(raw, req.headers['x-paystack-signature'] as string | undefined);

      if (!valid) {
        logger.warn(`Rejected ${provider} webhook with a bad signature`);
        return res.status(401).json({ success: false, message: 'Invalid signature' });
      }

      const event = JSON.parse(raw.toString('utf8'));
      const reference = provider === 'flutterwave'
        ? event?.data?.tx_ref
        : event?.data?.reference;

      if (!reference) {
        // Subscription and transfer events share the endpoint; ignore rather
        // than error, or the provider will retry them forever.
        return res.status(200).json({ success: true, message: 'Ignored' });
      }

      // Re-verified against the provider API rather than trusted from the
      // payload: a valid signature proves origin, not that this body reflects
      // the settled transaction.
      const tx = await verifyWithProvider(provider, reference);
      await fulfilOrder(reference, tx);

      // Always 200 on a processed event — a non-2xx makes providers retry, and
      // fulfilment is already idempotent.
      res.status(200).json({ success: true });
    } catch (err) { next(err); }
  };

export const paystackWebhook    = handleWebhook('paystack');
export const flutterwaveWebhook = handleWebhook('flutterwave');
