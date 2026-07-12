import { Router } from 'express';
import { listListings, createListing } from '@/controllers/market.controller';
import { requireAuth, optionalAuth } from '@/middleware/authMiddleware';

const router = Router();
router.get('/listings',  optionalAuth, listListings);
router.post('/listings', requireAuth, createListing);
export default router;
