import { Response, NextFunction } from 'express';
import { AuthRequest } from '@/middleware/authMiddleware';
import { getDoc, Collections } from '@/services/firebase/firestore.service';
import { exportWorkToPdf } from '@/services/export/pdf.service';
import { AppError } from '@/middleware/errorHandler';

export const exportWork = async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const { workId, format = 'pdf' } = req.body;
    const work = await getDoc<any>(Collections.WORKS, workId);
    if (!work) throw new AppError('Work not found', 404);
    if (work.authorId !== req.uid) throw new AppError('Forbidden', 403);

    if (format === 'pdf') {
      const buffer = await exportWorkToPdf(work.title, work.content ?? '');
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `attachment; filename="${work.title}.pdf"`);
      return res.send(buffer);
    }
    throw new AppError(`Export format '${format}' not yet supported`, 400);
  } catch (err) { next(err); }
};
