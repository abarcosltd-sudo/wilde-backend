import { Router } from 'express';
import { exportWork } from '@/controllers/export.controller';
import { requireAuth } from '@/middleware/authMiddleware';

const router = Router();
router.post('/', requireAuth, exportWork);
export default router;
