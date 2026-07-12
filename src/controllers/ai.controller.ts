import { Response, NextFunction } from 'express';
import { AuthRequest } from '@/middleware/authMiddleware';
import { generateCreativePrompt } from '@/services/ai/openai.service';
import { createDoc, Collections } from '@/services/firebase/firestore.service';
import { sendSuccess } from '@/utils/response';

export const generatePrompt = async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const { category, prompt } = req.body;
    const output = await generateCreativePrompt({ category, userPrompt: prompt, userId: req.uid! });
    await createDoc(Collections.PROMPTS, { userId: req.uid, category, prompt, output });
    sendSuccess(res, { output });
  } catch (err) { next(err); }
};
