import { Request, Response, NextFunction } from 'express';
import { adminAuth } from '@/config/firebase';
import { AppError } from './errorHandler';

export interface AuthRequest extends Request {
  uid?: string;
}

export const requireAuth = async (req: AuthRequest, res: Response, next: NextFunction) => {
  const token = req.headers.authorization?.split('Bearer ')[1];
  if (!token) return next(new AppError('Unauthorized', 401));
  try {
    const decoded = await adminAuth().verifyIdToken(token);
    req.uid = decoded.uid;
    next();
  } catch {
    next(new AppError('Invalid token', 401));
  }
};

export const optionalAuth = async (req: AuthRequest, _res: Response, next: NextFunction) => {
  const token = req.headers.authorization?.split('Bearer ')[1];
  if (token) {
    try {
      const decoded = await adminAuth().verifyIdToken(token);
      req.uid = decoded.uid;
    } catch { /* continue without uid */ }
  }
  next();
};
