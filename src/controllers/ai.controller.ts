import { Response, NextFunction } from 'express';
import { AuthRequest } from '@/middleware/authMiddleware';
import { AppError } from '@/middleware/errorHandler';
import { generateCreativePrompt } from '@/services/ai/openai.service';
import { GeneratePromptInput, listPromptsSchema } from '@/models/ai.model';
import { adminDb } from '@/config/firebase';
import { createDoc, Collections } from '@/services/firebase/firestore.service';
import { withIsoDates } from '@/utils/serialize';
import { sendSuccess } from '@/utils/response';
import { reservePrompt } from '@/services/premium/promptQuota';

export const generatePrompt = async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    // Already parsed and narrowed by `validate(generatePromptSchema)`.
    const input = req.body as GeneratePromptInput;
    const { workType, mode, topic, prompt } = input;

    // Free accounts have a daily allowance; a failed generation does not use it.
    const release = await reservePrompt(req.uid!);
    let output: string;
    try {
      output = await generateCreativePrompt(input);
    } catch (err) {
      await release().catch(() => {});
      throw err;
    }

    // Written server-side so the record can't drift from what the model
    // actually returned. `topic` is persisted now — the old version dropped it,
    // leaving history entries that couldn't say what they were asked for.
    // The excerpt is left out on purpose: it is a copy of unpublished writing.
    const record = { workType, mode, topic, prompt, output };
    const id = await createDoc(Collections.PROMPTS, { userId: req.uid, ...record });

    sendSuccess(res, { id, ...record }, 201);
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

    sendSuccess(res, snap.docs.map(doc => ({ id: doc.id, ...withIsoDates(doc.data()) })));
  } catch (err) { next(err); }
};
