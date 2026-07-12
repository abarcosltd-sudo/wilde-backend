import { Response, NextFunction } from 'express';
import { AuthRequest } from '@/middleware/authMiddleware';
import { adminDb } from '@/config/firebase';
import { Collections } from '@/services/firebase/firestore.service';
import { sendSuccess } from '@/utils/response';
import admin from 'firebase-admin';

export const listJobs = async (_req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const snap = await adminDb().collection(Collections.JOBS).orderBy('createdAt', 'desc').limit(30).get();
    sendSuccess(res, snap.docs.map(d => ({ id: d.id, ...d.data() })));
  } catch (err) { next(err); }
};

export const createJob = async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const ref = await adminDb().collection(Collections.JOBS).add({
      ...req.body, posterId: req.uid, applicantCount: 0,
      createdAt: admin.firestore.FieldValue.serverTimestamp(),
    });
    sendSuccess(res, { id: ref.id }, 201);
  } catch (err) { next(err); }
};

export const applyForJob = async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const { id } = req.params;
    const { coverLetter } = req.body;
    await adminDb().collection('JobApplications').add({
      jobId: id, applicantId: req.uid, coverLetter,
      status: 'pending',
      createdAt: admin.firestore.FieldValue.serverTimestamp(),
    });
    // increment applicant count
    await adminDb().collection(Collections.JOBS).doc(id).update({
      applicantCount: admin.firestore.FieldValue.increment(1),
    });
    sendSuccess(res, { applied: true });
  } catch (err) { next(err); }
};
