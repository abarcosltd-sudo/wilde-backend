import { Response, NextFunction } from 'express';
import { AuthRequest } from '@/middleware/authMiddleware';
import { adminDb } from '@/config/firebase';
import { Collections } from '@/services/firebase/firestore.service';
import { sendSuccess, sendPaginated } from '@/utils/response';
import { AppError } from '@/middleware/errorHandler';
import admin from 'firebase-admin';

export const listPosts = async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const { groupId, limit = 20, page = 1 } = req.query;
    let q = adminDb().collection(Collections.POSTS).orderBy('createdAt', 'desc');
    if (groupId) q = q.where('groupId', '==', groupId) as any;
    const snap = await q.limit(Number(limit)).get();
    const posts = snap.docs.map(d => ({ id: d.id, ...d.data() }));
    sendPaginated(res, posts, posts.length, Number(page), Number(limit));
  } catch (err) { next(err); }
};

export const createPost = async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const { content, groupId } = req.body;
    if (!content?.trim()) throw new AppError('Content is required', 422);
    const ref = await adminDb().collection(Collections.POSTS).add({
      authorId: req.uid, content, groupId: groupId ?? null,
      likeCount: 0, commentCount: 0,
      createdAt: admin.firestore.FieldValue.serverTimestamp(),
    });
    sendSuccess(res, { id: ref.id }, 201);
  } catch (err) { next(err); }
};

export const createGroup = async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const { name, description } = req.body;
    const ref = await adminDb().collection(Collections.GROUPS).add({
      name, description, createdBy: req.uid,
      memberCount: 1,
      createdAt: admin.firestore.FieldValue.serverTimestamp(),
    });
    await adminDb().collection(Collections.GROUP_MEMBERS).add({
      groupId: ref.id, userId: req.uid, role: 'admin',
      joinedAt: admin.firestore.FieldValue.serverTimestamp(),
    });
    sendSuccess(res, { id: ref.id }, 201);
  } catch (err) { next(err); }
};

export const listGroups = async (_req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const snap = await adminDb().collection(Collections.GROUPS).orderBy('memberCount', 'desc').limit(40).get();
    const groups = snap.docs.map(d => ({ id: d.id, ...d.data() }));
    sendSuccess(res, groups);
  } catch (err) { next(err); }
};
