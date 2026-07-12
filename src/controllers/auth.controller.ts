import { Response, NextFunction } from 'express';
import { AuthRequest } from '@/middleware/authMiddleware';
import { getDoc, createDoc, Collections } from '@/services/firebase/firestore.service';
import { sendSuccess } from '@/utils/response';
import { sendWelcomeEmail } from '@/services/email/mailer.service';

/** Called after Firebase client-side signup to sync profile to Firestore */
export const syncUser = async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const { uid } = req;
    if (!uid) throw new Error('No UID');
    const { displayName, username, email } = req.body;
    const existing = await getDoc(Collections.USERS, uid);
    if (!existing) {
      await createDoc(Collections.USERS, {
        uid, displayName, username, email,
        roles: [], isPremium: false,
        followersCount: 0, followingCount: 0, worksCount: 0, totalSales: 0, streakCount: 0,
      }, uid);
      await sendWelcomeEmail(email, displayName);
    }
    sendSuccess(res, { synced: true });
  } catch (err) { next(err); }
};
