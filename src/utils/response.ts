import { Response } from 'express';

export const sendSuccess = <T>(res: Response, data: T, status = 200, message?: string) =>
  res.status(status).json({ success: true, data, message });

export const sendPaginated = <T>(
  res: Response,
  data: T[],
  total: number,
  page: number,
  limit: number
) => res.json({ success: true, data, total, page, limit, hasMore: page * limit < total });
