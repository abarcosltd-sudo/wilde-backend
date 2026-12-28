/**
 * Seed, list and revoke the Wilde 100 allowlist.
 *
 *   npx ts-node scripts/invite.ts add    emails.txt
 *   npx ts-node scripts/invite.ts list
 *   npx ts-node scripts/invite.ts remove someone@example.com
 *   npx ts-node scripts/invite.ts close   # beta: only invitees get a profile
 *   npx ts-node scripts/invite.ts open    # back to public sign-up
 *
 * An `Invites` document is what firestore.rules looks for before it lets an
 * account create a profile. No client can read that collection, so this is the
 * only way in or out of the list — the Admin SDK bypasses rules entirely.
 *
 * Addresses are lowercased and used as the document id, matching the
 * `.lower()` in the rule. The id *is* the address: one document per mailbox
 * makes a duplicate invite impossible, and lets the rule answer with a single
 * exists() rather than a query it is not allowed to run.
 */
import { readFileSync } from 'fs';
import { initializeApp, cert, getApps } from 'firebase-admin/app';
import { getFirestore, FieldValue } from 'firebase-admin/firestore';
import * as dotenv from 'dotenv';

dotenv.config();

/** Rough shape check only — delivery is the real test of an address. */
const LOOKS_LIKE_EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

/** Firestore rejects a batch over 500 writes. */
const BATCH_LIMIT = 500;

const db = () => {
  if (!getApps().length) {
    const privateKey = process.env.FIREBASE_PRIVATE_KEY?.replace(/\\n/g, '\n');
    if (!privateKey || !process.env.FIREBASE_PROJECT_ID) {
      throw new Error('FIREBASE_PROJECT_ID and FIREBASE_PRIVATE_KEY must be set in .env');
    }
    initializeApp({
      credential: cert({
        projectId: process.env.FIREBASE_PROJECT_ID,
        clientEmail: process.env.FIREBASE_CLIENT_EMAIL,
        privateKey,
      }),
    });
  }
  return getFirestore();
};

/**
 * One address per line. Blank lines and `#` comments are skipped so the file
 * can carry notes, and anything that is not an address is reported rather than
 * written — a typo here locks a real person out, and the only symptom they see
 * is being told they are not invited.
 */
const readEmails = (path: string) => {
  const lines = readFileSync(path, 'utf8').split(/\r?\n/);
  const emails: string[] = [];
  const rejected: { line: number; text: string }[] = [];

  lines.forEach((raw, i) => {
    const text = raw.trim();
    if (!text || text.startsWith('#')) return;
    const email = text.toLowerCase();
    if (LOOKS_LIKE_EMAIL.test(email)) emails.push(email);
    else rejected.push({ line: i + 1, text });
  });

  return { emails: [...new Set(emails)], rejected };
};

const add = async (path: string) => {
  const { emails, rejected } = readEmails(path);

  if (rejected.length) {
    console.error(`\n${rejected.length} line(s) are not email addresses:`);
    rejected.forEach(r => console.error(`  line ${r.line}: ${r.text}`));
    console.error('\nNothing was written. Fix or comment out those lines and run again.');
    process.exit(1);
  }
  if (!emails.length) {
    console.error('No addresses found in that file.');
    process.exit(1);
  }

  const store = db();
  for (let i = 0; i < emails.length; i += BATCH_LIMIT) {
    const batch = store.batch();
    for (const email of emails.slice(i, i + BATCH_LIMIT)) {
      // merge: re-running the same file must not wipe an earlier invitedAt.
      batch.set(
        store.collection('Invites').doc(email),
        { invitedAt: FieldValue.serverTimestamp(), source: 'wilde-100' },
        { merge: true },
      );
    }
    await batch.commit();
  }

  console.log(`Invited ${emails.length} address(es).`);
  console.log('They can now request a sign-in link and create a profile.');
};

const list = async () => {
  const snap = await db().collection('Invites').get();
  if (snap.empty) {
    console.log('No invites yet.');
    return;
  }
  console.log(`${snap.size} invited:`);
  // Sorted so two runs can be diffed against each other.
  snap.docs.map(d => d.id).sort().forEach(id => console.log(`  ${id}`));
};

const remove = async (email: string) => {
  const id = email.trim().toLowerCase();
  const ref = db().collection('Invites').doc(id);
  if (!(await ref.get()).exists) {
    console.log(`${id} is not on the list; nothing to do.`);
    return;
  }
  await ref.delete();
  console.log(`Removed ${id}.`);
  // Worth being explicit: the gate is only checked when a profile is created.
  console.log('Note: this stops them creating a profile. Anyone who already '
    + 'has one keeps it — delete the Users document to remove their access.');
};

const setSignup = async (open: boolean) => {
  await db().collection('Config').doc('access').set({ openSignup: open }, { merge: true });
  console.log(open
    ? 'Sign-up is OPEN: anyone can create a profile.'
    : 'Sign-up is CLOSED: only invited addresses can create a profile.');
};

const main = async () => {
  const [command, arg] = process.argv.slice(2);
  switch (command) {
    case 'add':
      if (!arg) throw new Error('Usage: invite.ts add <file-of-emails>');
      return add(arg);
    case 'list':   return list();
    case 'remove':
      if (!arg) throw new Error('Usage: invite.ts remove <email>');
      return remove(arg);
    case 'close':  return setSignup(false);
    case 'open':   return setSignup(true);
    default:
      console.error('Commands: add <file> | list | remove <email> | close | open');
      process.exit(1);
  }
};

main()
  .then(() => process.exit(0))
  .catch((err) => { console.error(`Failed: ${err.message}`); process.exit(1); });
