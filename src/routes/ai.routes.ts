import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { generatePrompt, listPrompts } from '@/controllers/ai.controller';
import { requireAuth, AuthRequest } from '@/middleware/authMiddleware';
import { validate } from '@/middleware/validate';
import { AppError } from '@/middleware/errorHandler';
import { generatePromptSchema } from '@/models/ai.model';
import { promptsPerHour } from '@/services/premium/premium';

const router = Router();

/**
 * Keyed by uid rather than IP — every generation costs money, and the global
 * per-IP limiter in `app.ts` would let one account burn the budget from a
 * phone on mobile data while throttling a whole office behind one NAT.
 *
 * Mounted after `requireAuth`, so `req.uid` is always set by the time the key
 * is read.
 */
const aiRateLimit = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: promptsPerHour(),
  keyGenerator: (req) => (req as AuthRequest).uid ?? 'anonymous',
  handler: (_req, _res, next) =>
    next(new AppError('Hourly AI limit reached — try again later', 429, 'AI_QUOTA')),
});

router.post('/generate', requireAuth, aiRateLimit, validate(generatePromptSchema), generatePrompt);
router.get('/prompts',   requireAuth, listPrompts);

export default router;
