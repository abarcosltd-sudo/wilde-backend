import { adminDb } from '@/config/firebase';
import { Collections } from '@/services/firebase/firestore.service';
import { sendEmail } from '@/services/email/mailer.service';
import { logger } from '@/config/logger';

export const processReminders = async () => {
  const now  = new Date();
  const hour = now.getHours();

  const snap = await adminDb().collection(Collections.REMINDERS)
    .where('isActive', '==', true)
    .where('hour', '==', hour).get();

  logger.info(`Processing ${snap.size} reminders for hour ${hour}`);

  const batch = snap.docs.map(async (doc) => {
    const reminder = doc.data();
    await sendEmail(
      reminder.email,
      '🪶 Time to write — WILDE reminder',
      `<p>Hey ${reminder.displayName},</p>
       <p>Your daily writing session awaits. Keep your streak alive!</p>
       <p><a href="https://wilde.app/app/write">Start writing →</a></p>`
    );
  });

  await Promise.allSettled(batch);
};
