import { Router } from 'express';
import { setUserRole, getUserRole, usersAuthStatus } from '@/controllers/admin.controller';
import { requireAuth, requireRole } from '@/middleware/authMiddleware';

/**
 * Staff-only routes, under /admin.
 *
 * The admin panel's REST client has always pointed here
 * (`baseURL: ${VITE_API_BASE_URL}/admin`); until now nothing was mounted at
 * the path, so the one call it makes unconditionally — setting a role — failed.
 *
 * Only role management lives here so far. The panel's reads still go straight
 * to Firestore, which is what `VITE_ADMIN_DATA_SOURCE=firestore` (the default)
 * selects; the rest of `restRepository` stays unused until collection
 * endpoints exist to back it.
 */
const router = Router();

/**
 * Granting roles is superadmin-only, matching ROLE_PERMISSIONS in the panel,
 * where `users.role` belongs to superadmin alone. Enforced here as well
 * because the panel's check only decides what to draw.
 */
router.get('/users/:uid/role',  requireAuth, requireRole('superadmin'), getUserRole);
router.post('/users/:uid/role', requireAuth, requireRole('superadmin'), setUserRole);

/**
 * Open to every staff role, because all four hold `users.read` and this only
 * reports whether an account exists — no profile data, no claims. POST rather
 * than GET so a page of ids travels in the body instead of a query string.
 */
router.post(
  '/users/auth-status',
  requireAuth,
  requireRole('superadmin', 'admin', 'moderator', 'analyst'),
  usersAuthStatus,
);

export default router;
