import { Router } from 'express';
import { syncUser } from '@/controllers/auth.controller';
import { requireAuth } from '@/middleware/authMiddleware';

const router = Router();
router.post('/sync-user', requireAuth, syncUser);
export default router;
