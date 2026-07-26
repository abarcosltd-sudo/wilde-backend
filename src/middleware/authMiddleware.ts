import { Request, Response, NextFunction } from 'express';
import { adminAuth, isFirebaseReady } from '@/config/firebase';
import { logger } from '@/config/logger';
import { AppError } from './errorHandler';

export interface AuthRequest extends Request {
  uid?: string;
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
    next();
  } catch (err) {
    logger.debug(`Token verification failed: ${(err as Error).message}`);
    next(new AppError('Invalid token', 401));
  }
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
