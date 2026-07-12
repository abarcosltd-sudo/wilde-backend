import { Router } from 'express';
import { listWorks, getWork, createWork, updateWork, deleteWork } from '@/controllers/works.controller';
import { listChapters, createChapter, updateChapter } from '@/controllers/chapters.controller';
import { requireAuth, optionalAuth } from '@/middleware/authMiddleware';
import { validate } from '@/middleware/validate';
import { createWorkSchema, updateWorkSchema } from '@/models/work.model';

const router = Router();
router.get('/',    optionalAuth, listWorks);
router.get('/:id', optionalAuth, getWork);
router.post('/',    requireAuth, validate(createWorkSchema), createWork);
router.put('/:id',  requireAuth, validate(updateWorkSchema), updateWork);
router.delete('/:id', requireAuth, deleteWork);

// Chapters (nested)
router.get('/:workId/chapters',           optionalAuth, listChapters);
router.post('/:workId/chapters',          requireAuth, createChapter);
router.put('/:workId/chapters/:chapterId',requireAuth, updateChapter);

export default router;
