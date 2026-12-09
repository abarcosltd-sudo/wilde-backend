import { Router } from 'express';
import { listOrders, completeOrder } from '@/controllers/orders.controller';
import { requireAuth } from '@/middleware/authMiddleware';

const router = Router();

router.get('/',                 requireAuth, listOrders);
router.patch('/:id/complete',   requireAuth, completeOrder);

export default router;
