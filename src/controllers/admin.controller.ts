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

    /**
     * Narrow, not `.catch(() => null)`.
     *
     * Swallowing every failure here reported "No account with that id" for a
     * permissions problem, an Auth outage or a malformed id alike — sending
     * whoever read it hunting a data problem that may not exist. Only a
     * genuine `user-not-found` means what that message says.
     */
    let user;
    try {
      user = await adminAuth().getUser(uid);
    } catch (err) {
      const code = (err as { code?: string }).code;

      /**
       * A Users document can outlive its account: delete the account in the
       * Auth console and the Firestore document stays, so the panel keeps
       * listing a row with no sign-in behind it. A role is a custom claim on
       * an account, so there is nothing here to attach one to — but say which
       * of the two is missing, because the row on screen makes it look like
       * the account plainly exists.
       */
      if (code === 'auth/user-not-found') {
        throw new AppError(
          'That row has no sign-in account. Its Users record outlived the account it '
          + 'described — deleted and re-registered, most often — and a role is a claim on '
          + 'an account, so there is nothing to grant it to. Remove the stale row, or have '
          + 'them sign in again to get a fresh one.',
          404, 'NO_AUTH_ACCOUNT',
        );
      }
      if (code === 'auth/invalid-uid') {
        throw new AppError('That is not a valid account id.', 400, 'INVALID_UID');
      }
      // Anything else is a real fault. Let it surface as a 500 and be logged,
      // rather than be dressed up as a missing user.
      throw err;
    }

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

/**
 * Which of these Users documents have no sign-in account behind them.
 *
 * The panel's table reads Firestore, so it cannot tell that a row's account
 * has been deleted — the row looks entirely normal until someone tries to act
 * on it and gets a 404. This lets the table mark those rows up front.
 *
 * It takes the ids of the page on screen rather than scanning the directory:
 * `getUsers` resolves up to 100 identifiers in one call, which is one round
 * trip per page instead of a full listing per render.
 */
export const usersAuthStatus = async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const { uids } = req.body as { uids?: unknown };

    if (!Array.isArray(uids)) throw new AppError('Send { uids: string[] }', 400, 'BAD_REQUEST');

    // Drop anything that cannot be a uid before it reaches the SDK, which
    // rejects the whole batch for one malformed entry.
    const clean = uids.filter(
      (u): u is string => typeof u === 'string' && u.length > 0 && u.length <= 128,
    );
    if (clean.length === 0) return sendSuccess(res, { missing: [], checked: 0 });
    if (clean.length > MAX_UID_BATCH) {
      throw new AppError(
        `At most ${MAX_UID_BATCH} ids per request, got ${clean.length}`, 400, 'TOO_MANY',
      );
    }

    const result = await adminAuth().getUsers(clean.map((uid) => ({ uid })));

    /**
     * `notFound` echoes back the identifiers that matched nothing, in the form
     * they were sent — so this is the set of rows the panel should flag.
     */
    const missing = result.notFound
      .map((id) => ('uid' in id ? id.uid : undefined))
      .filter((uid): uid is string => Boolean(uid));

    return sendSuccess(res, { missing, checked: clean.length });
  } catch (err) { return next(err); }
};

/** `getUsers` accepts at most 100 identifiers per call. */
const MAX_UID_BATCH = 100;

/** The current staff role of one account, read from the signed claim. */
export const getUserRole = async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    /**
     * A read, so a missing account is worth reporting rather than hiding — but
     * it still must not stand in for every other failure. Same reasoning as
     * `setUserRole` above.
     */
    let user;
    try {
      user = await adminAuth().getUser(req.params.uid);
    } catch (err) {
      if ((err as { code?: string }).code === 'auth/user-not-found') {
        throw new AppError(
          'That row has no sign-in account — its Users record outlived the account.',
          404, 'NO_AUTH_ACCOUNT',
        );
      }
      throw err;
    }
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
