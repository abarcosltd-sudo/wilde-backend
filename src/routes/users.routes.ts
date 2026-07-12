import { Router } from 'express';
import { getUser, updateUser, followUser } from '@/controllers/users.controller';
import { requireAuth, optionalAuth } from '@/middleware/authMiddleware';
import { validate } from '@/middleware/validate';
import { updateUserSchema } from '@/models/user.model';

const router = Router();
router.get('/:uid',           optionalAuth, getUser);
router.put('/:uid',           requireAuth, validate(updateUserSchema), updateUser);
router.post('/:uid/follow',   requireAuth, followUser);
export default router;
