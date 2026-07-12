import { Response, NextFunction } from 'express';
import { AuthRequest } from '@/middleware/authMiddleware';
import { adminDb } from '@/config/firebase';
import { Collections } from '@/services/firebase/firestore.service';
import { sendSuccess, sendPaginated } from '@/utils/response';
import { AppError } from '@/middleware/errorHandler';

export const listWorks = async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const { type, status = 'published', limit = 20, page = 1 } = req.query;
    let query = adminDb().collection(Collections.WORKS).where('status', '==', status);
    if (type) query = query.where('type', '==', type) as any;
    const snap = await query.orderBy('createdAt', 'desc').limit(Number(limit)).get();
    const works = snap.docs.map(d => ({ id: d.id, ...d.data() }));
    sendPaginated(res, works, works.length, Number(page), Number(limit));
  } catch (err) { next(err); }
};

export const getWork = async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const snap = await adminDb().collection(Collections.WORKS).doc(req.params.id).get();
    if (!snap.exists) throw new AppError('Work not found', 404);
    sendSuccess(res, { id: snap.id, ...snap.data() });
  } catch (err) { next(err); }
};

export const createWork = async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const ref = await adminDb().collection(Collections.WORKS).add({
      ...req.body,
      authorId: req.uid,
      status: 'draft',
      viewCount: 0,
      likeCount: 0,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });
    sendSuccess(res, { id: ref.id }, 201);
  } catch (err) { next(err); }
};

export const updateWork = async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const ref = adminDb().collection(Collections.WORKS).doc(req.params.id);
    const snap = await ref.get();
    if (!snap.exists) throw new AppError('Work not found', 404);
    if (snap.data()?.authorId !== req.uid) throw new AppError('Forbidden', 403);
    await ref.update({ ...req.body, updatedAt: new Date().toISOString() });
    sendSuccess(res, { updated: true });
  } catch (err) { next(err); }
};

export const deleteWork = async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const ref = adminDb().collection(Collections.WORKS).doc(req.params.id);
    const snap = await ref.get();
    if (snap.data()?.authorId !== req.uid) throw new AppError('Forbidden', 403);
    await ref.delete();
    sendSuccess(res, { deleted: true });
  } catch (err) { next(err); }
};
