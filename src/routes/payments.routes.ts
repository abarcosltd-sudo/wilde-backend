import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import {
  initiatePayment, verifyPayment, getPremiumPricing, paystackWebhook, flutterwaveWebhook,
} from '@/controllers/payments.controller';
import { requireAuth, AuthRequest } from '@/middleware/authMiddleware';
import { validate } from '@/middleware/validate';
import { AppError } from '@/middleware/errorHandler';
import { initiatePaymentSchema } from '@/models/payment.model';

const router = Router();

/**
 * Per-uid, and tighter than the global limiter: each call creates an order and
 * a provider transaction, so a loop here leaves a trail of pending orders.
 */
const initiateRateLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  keyGenerator: (req) => (req as AuthRequest).uid ?? 'anonymous',
  handler: (_req, _res, next) =>
    next(new AppError('Too many payment attempts — try again shortly', 429, 'PAYMENT_QUOTA')),
});

// Unauthenticated by necessity — providers hold no Firebase token. Gated on the
// request signature inside the handler, and exempted from the global rate
// limiter in `app.ts` so a burst of retries is not throttled into failure.
router.post('/webhook/paystack',    paystackWebhook);
router.post('/webhook/flutterwave', flutterwaveWebhook);

router.get('/pricing/premium', requireAuth, getPremiumPricing);
router.post('/initiate',      requireAuth, initiateRateLimit, validate(initiatePaymentSchema), initiatePayment);
router.get('/verify/:ref',    requireAuth, verifyPayment);

export default router;
