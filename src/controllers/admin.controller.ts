import { Response, NextFunction } from 'express';
import { AuthRequest, StaffRole } from '@/middleware/authMiddleware';
import { adminAuth, adminDb } from '@/config/firebase';
import { updateDoc, getDoc, Collections } from '@/services/firebase/firestore.service';
import { sendSuccess } from '@/utils/response';
import { AppError } from '@/middleware/errorHandler';
import { logger } from '@/config/logger';

const STAFF_ROLES: StaffRole[] = ['superadmin', 'admin', 'moderator', 'analyst'];

/**
 * Set or clear a user's staff role.
 *
 * This is the endpoint the admin panel has been calling since it was built —
 * `POST {VITE_API_BASE_URL}/admin/users/:uid/role` — and which did not exist,
 * so every role change 404'd and the table kept showing the old value. That is
 * what "the role reverts" was.
 *
 * It has to live on the server: a custom claim is signed by the Admin SDK and
 * cannot be written from a browser. Which is the whole point — `firestore.rules`
 * reads the claim rather than the `role` field on the Users document precisely
 * because a user can write their own Users document.
 */
export const setUserRole = async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const { uid } = req.params;
    const { role } = req.body as { role: StaffRole | null };

    if (role !== null && !STAFF_ROLES.includes(role)) {
      throw new AppError(
        `Role must be null or one of: ${STAFF_ROLES.join(', ')}`, 400, 'INVALID_ROLE',
      );
    }

    /**
     * A superadmin may not drop their own role. Not paternalism: roles can only
     * be granted by a superadmin, so the last one to demote themselves locks
     * every remaining person out of the panel, with no way back in short of a
     * script run against the service account.
     */
    if (uid === req.uid && role !== 'superadmin') {
      throw new AppError(
        'You cannot change your own role. Ask another superadmin.', 400, 'SELF_DEMOTION',
      );
    }

    const user = await adminAuth().getUser(uid).catch(() => null);
    if (!user) throw new AppError('No account with that id', 404);

    /**
     * `setCustomUserClaims` REPLACES the whole claims object — it does not
     * merge. Passing `{ role }` alone would silently drop any other claim the
     * account carries. Spread what is already there, then delete the key
     * outright when clearing, so the token has no `role` rather than
     * `role: null` (rules read `.get('role', '')`, and a null would not match
     * any branch cleanly).
     */
    const claims: Record<string, unknown> = { ...(user.customClaims ?? {}) };
    if (role) claims.role = role;
    else delete claims.role;

    await adminAuth().setCustomUserClaims(uid, claims);

    /**
     * Mirror onto the Users document. The panel's table reads Firestore, not
     * tokens, so without this the change is real but invisible — which would
     * look exactly like the bug we are fixing. The claim above is what grants
     * access; this copy is for display only, and the rules say so.
     */
    await updateDoc(Collections.USERS, uid, { role: role ?? null });

    /**
     * Audit trail, in the collection the panel already reads. Fire-and-forget:
     * a failed audit write must not undo a role change that has already taken
     * effect in Auth.
     */
    adminDb().collection('AdminAudit').add({
      action: role ? 'user.role.set' : 'user.role.cleared',
      collection: 'Users',
      recordId: uid,
      actorId: req.uid,
      actorRole: req.role,
      after: { role: role ?? null },
      createdAt: new Date().toISOString(),
    }).catch((err) => logger.error(`Audit write failed for role change on ${uid}: ${err}`));

    logger.info(`Role for ${uid} set to ${role ?? 'none'} by ${req.uid}`);

    sendSuccess(res, {
      uid,
      role: role ?? null,
      /**
       * ID tokens live for an hour, so the account whose role just changed is
       * still carrying the old claim. They get the new access on their next
       * token refresh, or immediately if their client calls
       * `getIdToken(true)`. Said here so the panel can tell the operator
       * rather than leaving them to wonder why nothing happened.
       */
      takesEffect: 'on the user\'s next token refresh (within the hour)',
    });
  } catch (err) { next(err); }
};

/** The current staff role of one account, read from the signed claim. */
export const getUserRole = async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const user = await adminAuth().getUser(req.params.uid).catch(() => null);
    if (!user) throw new AppError('No account with that id', 404);
    const profile = await getDoc(Collections.USERS, req.params.uid);
    sendSuccess(res, {
      uid: req.params.uid,
      role: (user.customClaims?.role as StaffRole | undefined) ?? null,
      // Shown alongside so a mismatch between the two is visible rather than
      // silent. They drift if a Users document is edited directly.
      mirroredOnProfile: (profile as { role?: string } | null)?.role ?? null,
    });
  } catch (err) { next(err); }
};
