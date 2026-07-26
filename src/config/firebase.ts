import admin from 'firebase-admin';
import { logger } from './logger';
import { AppError } from '@/middleware/errorHandler';

let initialized = false;

const credentialsFromEnv = () => {
  const projectId   = process.env.FIREBASE_PROJECT_ID;
  const clientEmail = process.env.FIREBASE_CLIENT_EMAIL;
  // Render/Railway dashboards store the key with literal `\n` rather than real
  // newlines; `cert()` rejects it in that form.
  const privateKey  = process.env.FIREBASE_PRIVATE_KEY?.replace(/\\n/g, '\n');

  if (!projectId || !clientEmail || !privateKey) return null;
  return { projectId, clientEmail, privateKey };
};

/**
 * Idempotent, and safe to call before the environment is fully configured.
 *
 * Missing credentials are fatal in production — booting an API whose every
 * authenticated route is guaranteed to fail is worse than not booting. Outside
 * production they only warn, so the test suites (which assert that protected
 * routes reject unauthenticated callers) can import `app` without a service
 * account.
 */
export const initFirebase = () => {
  if (initialized) return true;

  const creds = credentialsFromEnv();
  if (!creds) {
    const msg = 'Firebase Admin credentials missing — set FIREBASE_PROJECT_ID, '
      + 'FIREBASE_CLIENT_EMAIL and FIREBASE_PRIVATE_KEY';
    if (process.env.NODE_ENV === 'production') throw new Error(msg);
    logger.warn(`${msg}. Authenticated routes will return 503 until this is fixed.`);
    return false;
  }

  admin.initializeApp({ credential: admin.credential.cert(creds) });
  initialized = true;
  logger.info(`Firebase Admin initialised for project ${creds.projectId}`);
  return true;
};

/**
 * Lets `requireAuth` tell "the server was never configured" apart from "this
 * token is bad" — without it, an uninitialised app throws inside the verify
 * call and every request looks like an invalid token.
 */
export const isFirebaseReady = () => initialized;

/**
 * Without this guard the SDK throws "The default Firebase app does not exist",
 * which reaches the client as an opaque 500 on every data route. A
 * misconfigured server should say so.
 */
const assertReady = () => {
  if (!initialized) {
    throw new AppError('Data store is not configured on this server', 503, 'FIREBASE_UNAVAILABLE');
  }
};

export const adminDb      = () => { assertReady(); return admin.firestore(); };
export const adminAuth    = () => { assertReady(); return admin.auth(); };
export const adminStorage = () => { assertReady(); return admin.storage(); };
