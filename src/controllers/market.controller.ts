import { Response, NextFunction } from 'express';
import { AuthRequest } from '@/middleware/authMiddleware';
import { adminDb } from '@/config/firebase';
import { Collections } from '@/services/firebase/firestore.service';
import { sendSuccess } from '@/utils/response';
import admin from 'firebase-admin';

export const listListings = async (_req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const snap = await adminDb().collection(Collections.GHOSTWRITER_LISTINGS)
      .where('isActive', '==', true)
      .orderBy('rating', 'desc')
      .limit(30).get();
    sendSuccess(res, snap.docs.map(d => ({ id: d.id, ...d.data() })));
  } catch (err) { next(err); }
};

export const createListing = async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const ref = await adminDb().collection(Collections.GHOSTWRITER_LISTINGS).add({
      ...req.body, userId: req.uid, rating: 0, reviewCount: 0, isActive: true,
      createdAt: admin.firestore.FieldValue.serverTimestamp(),
    });
    sendSuccess(res, { id: ref.id }, 201);
  } catch (err) { next(err); }
};
