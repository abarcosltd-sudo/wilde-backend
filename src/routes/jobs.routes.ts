import { Router } from 'express';
import { listJobs, createJob, applyForJob } from '@/controllers/jobs.controller';
import { requireAuth, optionalAuth } from '@/middleware/authMiddleware';
import { validate } from '@/middleware/validate';
import { createJobSchema } from '@/models/job.model';

const router = Router();
router.get('/',             optionalAuth, listJobs);
router.post('/',            requireAuth, validate(createJobSchema), createJob);
router.post('/:id/apply',   requireAuth, applyForJob);
export default router;
