import { Response, NextFunction } from 'express';
import admin from 'firebase-admin';
import { AuthRequest } from '@/middleware/authMiddleware';
import { AppError } from '@/middleware/errorHandler';
import { logger } from '@/config/logger';
import { adminDb } from '@/config/firebase';
import { Collections } from '@/services/firebase/firestore.service';
import { withIsoDates } from '@/utils/serialize';
import { sendSuccess } from '@/utils/response';

const PAGE_LIMIT = 50;

/**
 * Both sides of the caller's order history.
 *
 * Served from here rather than read straight from Firestore because it needs
 * two queries — one on `buyerId`, one on `sellerId` — and Firestore cannot OR
 * across different fields in a single query without its own composite index.
 */
export const listOrders = async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const uid = req.uid!;
    const orders = adminDb().collection(Collections.ORDERS);

    const [bought, sold] = await Promise.all([
      orders.where('buyerId',  '==', uid).orderBy('createdAt', 'desc').limit(PAGE_LIMIT).get(),
      orders.where('sellerId', '==', uid).orderBy('createdAt', 'desc').limit(PAGE_LIMIT).get(),
    ]);

    // `pending` is an abandoned checkout in all but the rare bank-transfer case,
    // and listing them would fill the screen with baskets nobody paid for. A
    // transfer still settling is reported on the payment callback page instead.
    const settled = (snap: admin.firestore.QuerySnapshot) => snap.docs
      .filter(doc => doc.data().status !== 'pending')
      .map(doc => ({ id: doc.id, ...withIsoDates(doc.data()) }));

    sendSuccess(res, { purchases: settled(bought), sales: settled(sold) });
  } catch (err) { next(err); }
};

/**
 * Marks a paid service order delivered.
 *
 * Either party may do it: the seller when they hand the work over, the buyer
 * when they confirm receipt. Letting both means neither can strand the order —
 * which matters because an order stuck at `active` also blocks the buyer from
 * leaving a review. No money moves here (payouts are not automated), so there
 * is nothing for the looser permission to put at risk.
 */
export const completeOrder = async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const uid = req.uid!;
    const orderRef = adminDb().collection(Collections.ORDERS).doc(req.params.id);

    const outcome = await adminDb().runTransaction(async (t) => {
      const snap = await t.get(orderRef);
      if (!snap.exists) throw new AppError('Order not found', 404);

      const order = snap.data()!;
      const isBuyer  = order.buyerId === uid;
      const isSeller = order.sellerId === uid;
      if (!isBuyer && !isSeller) throw new AppError('Not your order', 403);

      if (order.kind !== 'listing') {
        throw new AppError(
          'Only service orders are completed by hand',
          422, 'NOT_A_SERVICE_ORDER',
        );
      }

      // Idempotent: a double tap, or both parties confirming, is not an error.
      if (order.status === 'completed') {
        return { order, isBuyer, alreadyDone: true };
      }
      if (order.status !== 'active') {
        throw new AppError(
          `This order is ${order.status} and cannot be marked delivered`,
          422, 'ORDER_NOT_ACTIVE',
        );
      }

      t.update(orderRef, {
        status: 'completed',
        completedAt: admin.firestore.FieldValue.serverTimestamp(),
        completedBy: uid,
        updatedAt: admin.firestore.FieldValue.serverTimestamp(),
      });

      return { order, isBuyer, alreadyDone: false };
    });

    if (!outcome.alreadyDone) {
      await notifyCounterparty(outcome.order, outcome.isBuyer);
    }

    sendSuccess(res, { id: req.params.id, status: 'completed' });
  } catch (err) { next(err); }
};

const notifyCounterparty = async (
  order: admin.firestore.DocumentData,
  completedByBuyer: boolean,
) => {
  const userId = completedByBuyer ? order.sellerId : order.buyerId;
  const subject = order.description ?? 'your order';

  try {
    await adminDb().collection(Collections.NOTIFICATIONS).add({
      userId,
      icon: '✅',
      message: completedByBuyer
        ? `Delivery confirmed for "${subject}"`
        : `"${subject}" was marked delivered`,
      read: false,
      createdAt: admin.firestore.FieldValue.serverTimestamp(),
      updatedAt: admin.firestore.FieldValue.serverTimestamp(),
    });
  } catch (err) {
    // The order is already completed; a failed notification must not undo it.
    logger.error(`Could not notify counterparty on order completion: ${(err as Error).message}`);
  }
};
