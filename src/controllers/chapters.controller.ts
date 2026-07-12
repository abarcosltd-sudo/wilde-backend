import { Response, NextFunction } from 'express';
import { AuthRequest } from '@/middleware/authMiddleware';
import { adminDb } from '@/config/firebase';
import { Collections } from '@/services/firebase/firestore.service';
import { sendSuccess } from '@/utils/response';
import { AppError } from '@/middleware/errorHandler';
import admin from 'firebase-admin';

export const listChapters = async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const snap = await adminDb().collection(Collections.CHAPTERS)
      .where('workId', '==', req.params.workId)
      .orderBy('order', 'asc').get();
    sendSuccess(res, snap.docs.map(d => ({ id: d.id, ...d.data() })));
  } catch (err) { next(err); }
};

export const createChapter = async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const work = await adminDb().collection(Collections.WORKS).doc(req.params.workId).get();
    if (!work.exists) throw new AppError('Work not found', 404);
    if (work.data()?.authorId !== req.uid) throw new AppError('Forbidden', 403);
    const ref = await adminDb().collection(Collections.CHAPTERS).add({
      workId: req.params.workId, ...req.body,
      createdAt: admin.firestore.FieldValue.serverTimestamp(),
    });
    sendSuccess(res, { id: ref.id }, 201);
  } catch (err) { next(err); }
};

export const updateChapter = async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    await adminDb().collection(Collections.CHAPTERS).doc(req.params.chapterId).update({
      ...req.body, updatedAt: admin.firestore.FieldValue.serverTimestamp(),
    });
    sendSuccess(res, { updated: true });
  } catch (err) { next(err); }
};
