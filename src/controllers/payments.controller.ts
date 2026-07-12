import { Response, NextFunction } from 'express';
import { AuthRequest } from '@/middleware/authMiddleware';
import { initializeTransaction, verifyTransaction } from '@/services/payment/paystack.service';
import { createDoc, updateDoc, Collections } from '@/services/firebase/firestore.service';
import { sendSuccess } from '@/utils/response';

export const initiatePayment = async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const { orderId, amount, email, currency = 'NGN' } = req.body;
    const tx = await initializeTransaction({ email, amount: amount * 100, metadata: { orderId } });
    await updateDoc(Collections.ORDERS, orderId, { paymentRef: tx.reference, status: 'pending' });
    sendSuccess(res, { paymentUrl: tx.authorization_url, reference: tx.reference });
  } catch (err) { next(err); }
};

export const verifyPayment = async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const { ref } = req.params;
    const tx = await verifyTransaction(ref);
    if (tx.status === 'success') {
      await updateDoc(Collections.ORDERS, tx.metadata.orderId, { status: 'completed' });
    }
    sendSuccess(res, { verified: tx.status === 'success' });
  } catch (err) { next(err); }
};
