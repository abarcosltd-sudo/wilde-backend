import { adminDb } from '@/config/firebase';
import { Collections } from '@/services/firebase/firestore.service';
import { logger } from '@/config/logger';

/** Run daily — resets streaks for users who didn't write today */
export const processStreaks = async () => {
  const yesterday = new Date();
  yesterday.setDate(yesterday.getDate() - 1);
  logger.info(`Processing streaks for ${yesterday.toDateString()}`);
  // TODO: Query Streaks collection and update accordingly
};
