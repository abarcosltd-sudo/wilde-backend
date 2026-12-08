import { addMonths, addYears } from 'date-fns';
import { PremiumPlan } from '@/models/payment.model';

/** What a free account gets once the limits are switched on. */
export const FREE_WORDS_PER_WORK = 15_000;
export const FREE_PROMPTS_PER_DAY = 5;

/**
 * Off unless the operator says otherwise. Limits that bite before a payment has
 * worked end to end would leave free users stuck with no way to upgrade.
 */
export const premiumLimitsEnabled = () => process.env.PREMIUM_LIMITS_ENABLED === 'true';

/** Everyone, Premium included: each generation costs money. */
export const promptsPerHour = () => Number(process.env.AI_RATE_LIMIT_PER_HOUR ?? 30);

/** `premiumUntil` is a Firestore Timestamp when read through the Admin SDK. */
export const toDate = (value: unknown): Date | null => {
  if (value instanceof Date) return value;
  const asDate = (value as { toDate?: () => Date } | null | undefined)?.toDate;
  return typeof asDate === 'function' ? (value as { toDate: () => Date }).toDate() : null;
};

/**
 * `isPremium: true` with no end date is the old one-off purchase, which was sold
 * without expiry and so never lapses. Plans write `premiumUntil` instead.
 */
export const hasLifetimePremium = (user: Record<string, unknown> | undefined) =>
  user?.isPremium === true && !user.premiumUntil;

export const isPremiumActive = (
  user: Record<string, unknown> | undefined,
  now = new Date(),
) => {
  if (hasLifetimePremium(user)) return true;
  const until = toDate(user?.premiumUntil);
  return !!until && until.getTime() > now.getTime();
};

/**
 * Where a new payment leaves the expiry date. Renewing early adds to the time
 * already paid for rather than overwriting it.
 */
export const extendPremium = (
  user: Record<string, unknown> | undefined,
  plan: PremiumPlan,
  now = new Date(),
): Date => {
  const current = toDate(user?.premiumUntil);
  const from = current && current > now ? current : now;
  return plan === 'yearly' ? addYears(from, 1) : addMonths(from, 1);
};
