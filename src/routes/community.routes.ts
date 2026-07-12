import { Router } from 'express';
import { listPosts, createPost, listGroups, createGroup } from '@/controllers/community.controller';
import { requireAuth, optionalAuth } from '@/middleware/authMiddleware';
import { validate } from '@/middleware/validate';
import { createPostSchema } from '@/models/post.model';

const router = Router();
router.get('/posts',      optionalAuth, listPosts);
router.post('/posts',     requireAuth, validate(createPostSchema), createPost);
router.get('/groups',     optionalAuth, listGroups);
router.post('/groups',    requireAuth, createGroup);
export default router;
