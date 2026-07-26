import { Response, NextFunction } from 'express';
import { AuthRequest } from '@/middleware/authMiddleware';
import { AppError } from '@/middleware/errorHandler';
import { generateCreativePrompt } from '@/services/ai/openai.service';
import { GeneratePromptInput, listPromptsSchema } from '@/models/ai.model';
import { adminDb } from '@/config/firebase';
import { createDoc, Collections } from '@/services/firebase/firestore.service';
import { sendSuccess } from '@/utils/response';

/**
 * Firestore hands back `Timestamp` objects, which JSON-serialise to
 * `{_seconds, _nanoseconds}` — the frontend types `createdAt` as an ISO string
 * and passes it straight to `new Date(...)`. The frontend normalises this at
 * its own Firestore read boundary, but responses from this API bypass that, so
 * the conversion has to happen here too.
 */
const toIso = (value: unknown) =>
  value && typeof (value as { toDate?: () => Date }).toDate === 'function'
    ? (value as { toDate: () => Date }).toDate().toISOString()
    : null;

export const generatePrompt = async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    // Already parsed and narrowed by `validate(generatePromptSchema)`.
    const { workType, topic, prompt } = req.body as GeneratePromptInput;

    const output = await generateCreativePrompt({ workType, topic, prompt });

    // Written server-side so the record can't drift from what the model
    // actually returned. `topic` is persisted now — the old version dropped it,
    // leaving history entries that couldn't say what they were asked for.
    const id = await createDoc(Collections.PROMPTS, {
      userId: req.uid, workType, topic, prompt, output,
    });

    sendSuccess(res, { id, workType, topic, prompt, output }, 201);
  } catch (err) { next(err); }
};

export const listPrompts = async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const parsed = listPromptsSchema.safeParse(req.query);
    if (!parsed.success) {
      return next(new AppError(parsed.error.errors.map(e => e.message).join(', '), 422));
    }
    const { workType, limit } = parsed.data;

    // Scoped to the caller's own uid. The frontend used to run this query
    // directly against Firestore without a userId filter, which the Prompts
    // security rule rejects outright.
    let query = adminDb().collection(Collections.PROMPTS).where('userId', '==', req.uid);
    if (workType) query = query.where('workType', '==', workType);

    const snap = await query.orderBy('createdAt', 'desc').limit(limit).get();

    sendSuccess(res, snap.docs.map(doc => {
      const { createdAt, updatedAt, ...rest } = doc.data();
      return { id: doc.id, ...rest, createdAt: toIso(createdAt), updatedAt: toIso(updatedAt) };
    }));
  } catch (err) { next(err); }
};
