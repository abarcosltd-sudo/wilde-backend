import admin from 'firebase-admin';
import { adminDb } from '@/config/firebase';
import { Collections } from '@/services/firebase/firestore.service';
import { AppError } from '@/middleware/errorHandler';
import { FREE_PROMPTS_PER_DAY, isPremiumActive, premiumLimitsEnabled } from './premium';

/** The day rolls over at midnight in Lagos, which is UTC+1 all year. */
export const quotaDay = (now = new Date()) =>
  new Date(now.getTime() + 60 * 60 * 1000).toISOString().slice(0, 10);

/**
 * Takes one of today's free prompts before the model is called, and returns a
 * function that gives it back if the call fails.
 *
 * Kept as its own counter rather than counted from `Prompts`: users may delete
 * their prompt history, which would otherwise reset the allowance. No security
 * rule matches `PromptUsage`, so the browser can neither read nor write it.
 */
export const reservePrompt = async (uid: string): Promise<() => Promise<void>> => {
  const nothingToReturn = async () => {};
  if (!premiumLimitsEnabled()) return nothingToReturn;

  const db = adminDb();
  const user = await db.collection(Collections.USERS).doc(uid).get();
  if (isPremiumActive(user.data())) return nothingToReturn;

  const ref = db.collection(Collections.PROMPT_USAGE).doc(uid);
  const day = quotaDay();

  // A transaction, so two taps at once cannot both take the last prompt.
  await db.runTransaction(async (t) => {
    const snap = await t.get(ref);
    const used = snap.data()?.day === day ? Number(snap.data()?.count ?? 0) : 0;

    if (used >= FREE_PROMPTS_PER_DAY) {
      throw new AppError(
        `You've used today's ${FREE_PROMPTS_PER_DAY} free prompts. They reset at midnight (Lagos time), ` +
        'or get Premium from Settings for more.',
        429, 'AI_DAILY_LIMIT',
      );
    }

    t.set(ref, { day, count: used + 1 });
  });

  return async () => {
    await ref.update({ count: admin.firestore.FieldValue.increment(-1) });
  };
};
