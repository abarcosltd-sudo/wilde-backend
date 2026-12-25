import { Router } from 'express';
import authRoutes        from './auth.routes';
import userRoutes        from './users.routes';
import workRoutes        from './works.routes';
import communityRoutes   from './community.routes';
import aiRoutes          from './ai.routes';
import marketRoutes      from './market.routes';
import jobRoutes         from './jobs.routes';
import paymentRoutes     from './payments.routes';
import orderRoutes       from './orders.routes';
import exportRoutes      from './export.routes';
import notificationRoutes from './notifications.routes';
import adminRoutes        from './admin.routes';

const router = Router();

router.use('/auth',          authRoutes);
router.use('/users',         userRoutes);
router.use('/works',         workRoutes);
router.use('/community',     communityRoutes);
router.use('/ai',            aiRoutes);
router.use('/market',        marketRoutes);
router.use('/jobs',          jobRoutes);
router.use('/payments',      paymentRoutes);
router.use('/orders',        orderRoutes);
router.use('/export',        exportRoutes);
router.use('/notifications', notificationRoutes);
// Staff-only. The admin panel's REST client is configured with this prefix.
router.use('/admin',         adminRoutes);

router.get('/health', (_req, res) => res.json({ status: 'ok', app: 'WILDE API' }));

export default router;
