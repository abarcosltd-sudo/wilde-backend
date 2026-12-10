import admin from 'firebase-admin';
import { adminDb } from '@/config/firebase';
import { Collections } from '@/services/firebase/firestore.service';
import { logger } from '@/config/logger';
import { PLATFORM_SELLER_ID } from './pricing.service';
import { extendPremium } from '@/services/premium/premium';
import { PremiumPlan } from '@/models/payment.model';
import { ProviderTransaction } from './paystack.service';

export interface FulfilmentResult {
  orderId: string;
  /** `active` is a paid service order the seller still owes work on. */
  status: 'completed' | 'active' | 'cancelled' | 'disputed' | 'pending';
  /** True when the order was already settled — the caller did no work. */
  alreadyFulfilled: boolean;
  kind: string;
  workId?: string;
}

/**
 * Orders are found by the reference we generated at initiate time rather than
 * by provider metadata, so the same lookup works for both providers and for a
 * user-triggered verify.
 */
const findOrderByReference = async (reference: string) => {
  const snap = await adminDb().collection(Collections.ORDERS)
    .where('paymentRef', '==', reference).limit(1).get();
  return snap.empty ? null : snap.docs[0];
};

/**
 * Settles a paid order exactly once.
 *
 * Runs in a Firestore transaction and re-reads the order inside it, so two
 * concurrent callers — the provider's webhook and the buyer landing back on the
 * callback page, which routinely race — cannot both apply the side effects.
 * Returns `null` for a reference we never issued.
 */
export const fulfilOrder = async (
  reference: string,
  tx: ProviderTransaction,
): Promise<FulfilmentResult | null> => {
  const orderDoc = await findOrderByReference(reference);
  if (!orderDoc) {
    logger.warn(`Payment callback for unknown reference ${reference}`);
    return null;
  }

  const db = adminDb();
  const orderRef = orderDoc.ref;

  const result = await db.runTransaction<FulfilmentResult>(async (t) => {
    const fresh = await t.get(orderRef);
    const order = fresh.data()!;

    const base = { orderId: orderRef.id, kind: order.kind as string, workId: order.workId as string | undefined };

    // `active` counts as settled here: a service order that has been paid for is
    // finished as far as payment goes. Without it, a webhook arriving after the
    // buyer's own verify call would fall through and increment the seller's
    // revenue a second time.
    if (order.status === 'completed' || order.status === 'active') {
      return { ...base, status: order.status as 'completed' | 'active', alreadyFulfilled: true };
    }

    // Still in flight — a bank transfer awaiting confirmation, say. Leave the
    // order alone and let a later webhook settle it; cancelling here would
    // abandon a payment that is about to succeed.
    if (tx.status === 'pending') {
      return { ...base, status: 'pending' as const, alreadyFulfilled: false };
    }

    if (tx.status !== 'success') {
      t.update(orderRef, {
        status: 'cancelled',
        updatedAt: admin.firestore.FieldValue.serverTimestamp(),
      });
      return { ...base, status: 'cancelled' as const, alreadyFulfilled: false };
    }

    // Underpayment or a currency swap means the money that arrived is not the
    // money we asked for. Flagged for a human rather than silently unlocked.
    const expected = Number(order.amount);
    if (tx.amount < expected || tx.currency !== order.currency) {
      logger.error(
        `Amount mismatch on ${reference}: charged ${tx.amount} ${tx.currency}, expected ${expected} ${order.currency}`,
      );
      t.update(orderRef, {
        status: 'disputed',
        updatedAt: admin.firestore.FieldValue.serverTimestamp(),
      });
      return { ...base, status: 'disputed' as const, alreadyFulfilled: false };
    }

    /**
     * A work unlocks and premium applies the instant the money lands, so those
     * orders are finished. A service has only been *paid for* — the seller still
     * owes the work — so it enters `active` and is completed by either party on
     * delivery (`PATCH /api/orders/:id/complete`).
     */
    const settled = order.kind === 'listing' ? 'active' as const : 'completed' as const;

    // Read before any write: Firestore transactions reject a read that follows
    // one. Needed to add the new period on to whatever is still unused.
    const buyerRef = order.kind === 'premium'
      ? db.collection(Collections.USERS).doc(order.buyerId)
      : null;
    const buyer = buyerRef ? (await t.get(buyerRef)).data() : undefined;

    t.update(orderRef, {
      status: settled,
      paidAt: admin.firestore.FieldValue.serverTimestamp(),
      updatedAt: admin.firestore.FieldValue.serverTimestamp(),
    });

    if (buyerRef) {
      const plan = order.plan as PremiumPlan | undefined;
      // No plan means a checkout started before plans existed, when Premium was
      // sold as a one-off with no expiry. It is honoured as sold.
      const grant = plan
        ? {
            premiumPlan:  plan,
            premiumUntil: admin.firestore.Timestamp.fromDate(extendPremium(buyer, plan)),
          }
        : { isPremium: true };

      // `set` with merge rather than `update`: a Users document that somehow
      // went missing should not strand a payment that already succeeded.
      t.set(buyerRef, {
        ...grant,
        updatedAt: admin.firestore.FieldValue.serverTimestamp(),
      }, { merge: true });
    } else if (!order.isTest && order.sellerId && order.sellerId !== PLATFORM_SELLER_ID) {
      // `totalSales` renders through `formatCurrency` on the profile dashboard,
      // so it is a running revenue total, not a count of sales.
      t.set(db.collection(Collections.USERS).doc(order.sellerId), {
        totalSales: admin.firestore.FieldValue.increment(expected),
        updatedAt: admin.firestore.FieldValue.serverTimestamp(),
      }, { merge: true });
    }

    return { ...base, status: settled, alreadyFulfilled: false };
  });

  // Outside the transaction: these are reporting, and must not be retried or
  // rolled back with it.
  if (!result.alreadyFulfilled && result.status !== 'pending') {
    await recordPaymentOutcome(reference, result.status, tx);
    // No "you made a sale" for a test payment: the seller earned nothing.
    if (!orderDoc.data().isTest && (result.status === 'completed' || result.status === 'active')) {
      await notifySeller(orderDoc.data(), result);
    }
  }

  return result;
};

const recordPaymentOutcome = async (
  reference: string,
  status: string,
  tx: ProviderTransaction,
) => {
  try {
    const snap = await adminDb().collection(Collections.PAYMENTS)
      .where('reference', '==', reference).limit(1).get();
    if (snap.empty) return;

    await snap.docs[0].ref.update({
      status,
      paidAmount: tx.amount,
      updatedAt: admin.firestore.FieldValue.serverTimestamp(),
    });
  } catch (err) {
    logger.error(`Could not update Payments record for ${reference}: ${(err as Error).message}`);
  }
};

const notifySeller = async (order: admin.firestore.DocumentData, result: FulfilmentResult) => {
  if (!order.sellerId || order.sellerId === PLATFORM_SELLER_ID) return;

  try {
    // A service order asks the seller for something; a work sale does not.
    const isService = order.kind === 'listing';

    await adminDb().collection(Collections.NOTIFICATIONS).add({
      userId: order.sellerId,
      icon: isService ? '📦' : '💰',
      message: isService
        ? `New order: ${order.description ?? 'a service'} — mark it delivered when it's done`
        : `You made a sale: ${order.description ?? 'a purchase'}`,
      read: false,
      createdAt: admin.firestore.FieldValue.serverTimestamp(),
      updatedAt: admin.firestore.FieldValue.serverTimestamp(),
    });
  } catch (err) {
    // A sale that completed must not fail because the notification did.
    logger.error(`Could not notify seller for order ${result.orderId}: ${(err as Error).message}`);
  }
};
