import { Router } from 'express';
import { requireAuth } from '@/middleware/authMiddleware';
import { adminDb } from '@/config/firebase';
import { Collections } from '@/services/firebase/firestore.service';
import { sendSuccess } from '@/utils/response';

const router = Router();

router.get('/', requireAuth, async (req: any, res, next) => {
  try {
    const snap = await adminDb().collection(Collections.NOTIFICATIONS)
      .where('userId', '==', req.uid)
      .orderBy('createdAt', 'desc').limit(50).get();
    sendSuccess(res, snap.docs.map(d => ({ id: d.id, ...d.data() })));
  } catch (err) { next(err); }
});

router.patch('/:id/read', requireAuth, async (req: any, res, next) => {
  try {
    await adminDb().collection(Collections.NOTIFICATIONS).doc(req.params.id).update({ read: true });
    sendSuccess(res, { updated: true });
  } catch (err) { next(err); }
});

export default router;
