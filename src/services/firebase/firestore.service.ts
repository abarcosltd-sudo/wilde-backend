import admin from 'firebase-admin';
import { adminDb } from '@/config/firebase';

export const Collections = {
  USERS:                'Users',
  FOLLOWS:              'Follows',
  WORKS:                'Works',
  CHAPTERS:             'Chapters',
  GROUPS:               'Groups',
  GROUP_MEMBERS:        'GroupMembers',
  POSTS:                'Posts',
  COMMENTS:             'Comments',
  GHOSTWRITER_LISTINGS: 'GhostwriterListings',
  ORDERS:               'Orders',
  STREAKS:              'Streaks',
  REMINDERS:            'Reminders',
  PROMPTS:              'Prompts',
  PAYMENTS:             'Payments',
  JOBS:                 'Jobs',
  NOTIFICATIONS:        'Notifications',
  PROMPT_USAGE:         'PromptUsage',
} as const;

export const getDoc = async <T>(col: string, id: string): Promise<T | null> => {
  const snap = await adminDb().collection(col).doc(id).get();
  return snap.exists ? ({ id: snap.id, ...snap.data() } as T) : null;
};

export const createDoc = async (col: string, data: Record<string, unknown>, id?: string) => {
  const payload = { ...data, createdAt: admin.firestore.FieldValue.serverTimestamp(), updatedAt: admin.firestore.FieldValue.serverTimestamp() };
  if (id) { await adminDb().collection(col).doc(id).set(payload); return id; }
  const ref = await adminDb().collection(col).add(payload);
  return ref.id;
};

export const updateDoc = (col: string, id: string, data: Record<string, unknown>) =>
  adminDb().collection(col).doc(id).update({ ...data, updatedAt: admin.firestore.FieldValue.serverTimestamp() });

export const deleteDoc = (col: string, id: string) =>
  adminDb().collection(col).doc(id).delete();
