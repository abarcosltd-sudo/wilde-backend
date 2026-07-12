import { Request, Response, NextFunction } from 'express';
import { logger } from '@/config/logger';

export class AppError extends Error {
  constructor(message: string, public statusCode = 500, public code?: string) {
    super(message);
    this.name = 'AppError';
  }
}

export const errorHandler = (
  err: Error, _req: Request, res: Response, _next: NextFunction
) => {
  if (err instanceof AppError) {
    return res.status(err.statusCode).json({ success: false, message: err.message, code: err.code });
  }
  logger.error(err.stack ?? err.message);
  res.status(500).json({ success: false, message: 'Internal server error' });
};
