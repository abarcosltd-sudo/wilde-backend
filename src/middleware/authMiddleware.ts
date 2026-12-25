import { Request, Response, NextFunction } from 'express';
import { adminAuth, isFirebaseReady } from '@/config/firebase';
import { logger } from '@/config/logger';
import { AppError } from './errorHandler';

export type StaffRole = 'superadmin' | 'admin' | 'moderator' | 'analyst';

export interface AuthRequest extends Request {
  uid?: string;
  /**
   * The caller's staff role, taken from the signed custom claim on their token
   * — never from the `role` field on their Users document. That field is
   * writable by the user it describes, so trusting it would let anyone promote
   * themselves. `firestore.rules` draws the same distinction, for the same
   * reason.
   */
  role?: StaffRole;
}

export const requireAuth = async (req: AuthRequest, res: Response, next: NextFunction) => {
  const token = req.headers.authorization?.split('Bearer ')[1];
  // Checked before server readiness: sending no credentials is a complete
  // answer on its own, whatever state the server is in.
  if (!token) return next(new AppError('Unauthorized', 401));

  // Distinguishes a misconfigured server from a bad token. Previously an
  // uninitialised Admin SDK threw inside the try below and surfaced as
  // "Invalid token", which is a hard failure to diagnose from the client.
  if (!isFirebaseReady()) {
    return next(new AppError('Auth is not configured on this server', 503, 'AUTH_UNAVAILABLE'));
  }

  try {
    const decoded = await adminAuth().verifyIdToken(token);
    req.uid = decoded.uid;
    req.role = STAFF_ROLES.includes(decoded.role) ? (decoded.role as StaffRole) : undefined;
    next();
  } catch (err) {
    logger.debug(`Token verification failed: ${(err as Error).message}`);
    next(new AppError('Invalid token', 401));
  }
};

const STAFF_ROLES: string[] = ['superadmin', 'admin', 'moderator', 'analyst'];

/**
 * Gate a route on the caller's staff role. Use after `requireAuth`.
 *
 * A claim set a moment ago is not in a token the client is already holding —
 * ID tokens are good for an hour. The client has to call `getIdToken(true)`
 * after a role change for the new claim to take effect, which is why
 * `setUserRole` tells the caller so in its response.
 */
export const requireRole = (...allowed: StaffRole[]) =>
  (req: AuthRequest, _res: Response, next: NextFunction) => {
    if (!req.role) return next(new AppError('Staff access required', 403, 'NOT_STAFF'));
    if (!allowed.includes(req.role)) {
      return next(new AppError(
        `This action needs one of: ${allowed.join(', ')}`, 403, 'INSUFFICIENT_ROLE',
      ));
    }
    next();
  };

export const optionalAuth = async (req: AuthRequest, _res: Response, next: NextFunction) => {
  if (!isFirebaseReady()) return next();

  const token = req.headers.authorization?.split('Bearer ')[1];
  if (token) {
    try {
      const decoded = await adminAuth().verifyIdToken(token);
      req.uid = decoded.uid;
    } catch { /* continue without uid */ }
  }
  next();
};
