import { Router } from 'express';
import { generatePrompt } from '@/controllers/ai.controller';
import { requireAuth } from '@/middleware/authMiddleware';

const router = Router();
router.post('/generate', requireAuth, generatePrompt);
export default router;
