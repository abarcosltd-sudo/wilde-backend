import { Response, NextFunction } from 'express';
import { AuthRequest } from '@/middleware/authMiddleware';
import { getDoc, updateDoc, createDoc, deleteDoc, Collections } from '@/services/firebase/firestore.service';
import { adminDb } from '@/config/firebase';
import { sendSuccess } from '@/utils/response';
import { AppError } from '@/middleware/errorHandler';

export const getUser = async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const user = await getDoc(Collections.USERS, req.params.uid);
    if (!user) throw new AppError('User not found', 404);
    sendSuccess(res, user);
  } catch (err) { next(err); }
};

export const updateUser = async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    if (req.params.uid !== req.uid) throw new AppError('Forbidden', 403);
    const allowed = ['displayName', 'bio', 'photoURL', 'roles'];
    const update  = Object.fromEntries(Object.entries(req.body).filter(([k]) => allowed.includes(k)));
    await updateDoc(Collections.USERS, req.uid!, update);
    sendSuccess(res, { updated: true });
  } catch (err) { next(err); }
};

export const followUser = async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const { uid: targetUid } = req.params;
    const myUid = req.uid!;
    if (myUid === targetUid) throw new AppError('Cannot follow yourself', 400);

    const followId = `${myUid}_${targetUid}`;
    const existing = await getDoc(Collections.FOLLOWS, followId);

    if (existing) {
      await deleteDoc(Collections.FOLLOWS, followId);
      sendSuccess(res, { following: false });
    } else {
      await createDoc(Collections.FOLLOWS, { followerId: myUid, followingId: targetUid }, followId);
      sendSuccess(res, { following: true });
    }
  } catch (err) { next(err); }
};
