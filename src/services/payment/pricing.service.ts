import { adminDb } from '@/config/firebase';
import { Collections } from '@/services/firebase/firestore.service';
import { AppError } from '@/middleware/errorHandler';
import { Currency, PurchaseKind } from '@/models/payment.model';

/**
 * Stands in for the seller on a premium subscription, which is bought from the
 * platform rather than from another creative. It can never collide with a real
 * uid, so queries that match a seller against a creator's uid (review
 * eligibility, for one) skip these orders naturally.
 */
export const PLATFORM_SELLER_ID = 'platform';

const DEFAULT_PREMIUM_PRICE_NGN = 2999;

/**
 * Smallest amount the providers will charge. Mirrors `MIN_PRICE` in the
 * frontend's constants, which stops a work being priced this low in the first
 * place; enforced again here because that check runs in a browser.
 */
const MIN_PRICE: Record<Currency, number> = { NGN: 100, USD: 1 };

const assertChargeable = (amount: number, currency: Currency) => {
  if (amount < MIN_PRICE[currency]) {
    throw new AppError(
      `This is priced below the ${MIN_PRICE[currency]} ${currency} minimum a card payment allows`,
      422, 'BELOW_MINIMUM',
    );
  }
};

export interface ResolvedPurchase {
  kind: PurchaseKind;
  targetId: string | null;
  /** Major units — naira, not kobo. Providers differ, so conversion is theirs. */
  amount: number;
  currency: Currency;
  sellerId: string;
  description: string;
}

/**
 * The single source of truth for what a purchase costs. Everything here is read
 * from Firestore or from configuration; nothing comes from the request body.
 */
export const resolvePurchase = async (
  kind: PurchaseKind,
  targetId: string | undefined,
  buyerId: string,
): Promise<ResolvedPurchase> => {
  if (kind === 'premium') {
    return {
      kind,
      targetId: null,
      amount: Number(process.env.PREMIUM_PRICE_NGN ?? DEFAULT_PREMIUM_PRICE_NGN),
      currency: 'NGN',
      sellerId: PLATFORM_SELLER_ID,
      description: 'WILDE Premium',
    };
  }

  // Guaranteed by the schema's refine, restated for the type narrowing.
  if (!targetId) throw new AppError('targetId is required', 422);

  if (kind === 'work') {
    const snap = await adminDb().collection(Collections.WORKS).doc(targetId).get();
    if (!snap.exists) throw new AppError('Work not found', 404);

    const work = snap.data()!;
    const amount = Number(work.price ?? 0);
    if (amount <= 0) throw new AppError('This work is not for sale', 422);
    if (work.authorId === buyerId) throw new AppError('You already own this work', 422);

    const currency = (work.currency as Currency) ?? 'NGN';
    assertChargeable(amount, currency);
    await assertNotAlreadyBought(buyerId, 'workId', targetId);

    return {
      kind,
      targetId,
      amount,
      currency,
      sellerId: work.authorId,
      description: `Unlock "${work.title}"`,
    };
  }

  const snap = await adminDb().collection(Collections.GHOSTWRITER_LISTINGS).doc(targetId).get();
  if (!snap.exists) throw new AppError('Listing not found', 404);

  const listing = snap.data()!;
  const amount = Number(listing.pricePerProject ?? 0);
  if (amount <= 0) throw new AppError('This listing has no price set', 422);
  if (listing.userId === buyerId) throw new AppError('You cannot buy your own listing', 422);
  if (listing.isActive === false) throw new AppError('This listing is no longer available', 422);

  const listingCurrency = (listing.currency as Currency) ?? 'NGN';
  assertChargeable(amount, listingCurrency);

  return {
    kind,
    targetId,
    amount,
    currency: listingCurrency,
    sellerId: listing.userId,
    description: listing.title ?? 'Ghostwriting service',
  };
};

/**
 * A work unlocks permanently, so a second purchase would take money for
 * something the buyer already has. Listings are per-project and may legitimately
 * be bought more than once, so this is not applied to them.
 */
const assertNotAlreadyBought = async (buyerId: string, field: string, targetId: string) => {
  const existing = await adminDb().collection(Collections.ORDERS)
    .where('buyerId', '==', buyerId)
    .where(field, '==', targetId)
    .where('status', '==', 'completed')
    .limit(1).get();

  if (!existing.empty) throw new AppError('You have already bought this', 409, 'ALREADY_PURCHASED');
};
