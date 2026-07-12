import { Router } from 'express';
import { initiatePayment, verifyPayment } from '@/controllers/payments.controller';
import { requireAuth } from '@/middleware/authMiddleware';

const router = Router();
router.post('/initiate',       requireAuth, initiatePayment);
router.get('/verify/:ref',     requireAuth, verifyPayment);
export default router;
