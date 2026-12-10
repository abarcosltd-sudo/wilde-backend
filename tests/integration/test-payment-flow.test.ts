/**
 * A test payment through the real routes, with an in-memory stand-in for
 * Firebase: start it, come back, and see what was granted.
 */
type Doc = Record<string, any>;

const store: Record<string, Map<string, Doc>> = {};
const table = (name: string) => (store[name] ??= new Map());
let nextId = 0;

const docRef = (name: string, id: string) => ({
  id,
  get: async () => ({ exists: table(name).has(id), data: () => table(name).get(id) }),
  update: async (data: Doc) => { table(name).set(id, { ...table(name).get(id), ...data }); },
  set: async (data: Doc) => { table(name).set(id, { ...table(name).get(id), ...data }); },
});

const query = (name: string, filters: [string, unknown][] = []) => ({
  where: (field: string, _op: string, value: unknown) => query(name, [...filters, [field, value]]),
  limit: () => query(name, filters),
  get: async () => {
    const docs = [...table(name)]
      .filter(([, d]) => filters.every(([field, value]) => d[field] === value))
      .map(([id, d]) => ({ id, ref: docRef(name, id), data: () => d }));
    return { empty: docs.length === 0, docs };
  },
});

const db = {
  collection: (name: string) => ({
    ...query(name),
    doc: (id: string) => docRef(name, id),
    add: async (data: Doc) => {
      const id = `doc${++nextId}`;
      table(name).set(id, data);
      return docRef(name, id);
    },
  }),
  runTransaction: async (fn: (t: unknown) => unknown) => fn({
    get: (ref: ReturnType<typeof docRef>) => ref.get(),
    update: (ref: ReturnType<typeof docRef>, data: Doc) => ref.update(data),
    set: (ref: ReturnType<typeof docRef>, data: Doc) => ref.set(data),
  }),
};

jest.mock('@/config/firebase', () => ({
  initFirebase: () => {},
  isFirebaseReady: () => true,
  adminDb: () => db,
  // The bearer token doubles as the user id.
  adminAuth: () => ({
    verifyIdToken: async (token: string) => ({ uid: token }),
    getUser: async (uid: string) => ({ uid, email: `${uid}@example.com` }),
  }),
}));

import request from 'supertest';
import app from '../../src/app';
import { Collections } from '../../src/services/firebase/firestore.service';

const as = (uid: string) => ({ Authorization: `Bearer ${uid}` });

const start = (uid: string, testOutcome: string) =>
  request(app).post('/api/payments/initiate').set(as(uid))
    .send({ kind: 'premium', plan: 'monthly', provider: 'test', testOutcome });

const verify = (uid: string, reference: string) =>
  request(app).get(`/api/payments/verify/${reference}`).set(as(uid));

beforeAll(() => { process.env.TEST_PAYMENT_USER_IDS = 'tester'; });
afterAll(() => { delete process.env.TEST_PAYMENT_USER_IDS; });
beforeEach(() => { Object.values(store).forEach(t => t.clear()); });

describe('test payment flow', () => {
  it('offers test payments to testers only', async () => {
    const tester = await request(app).get('/api/payments/pricing/premium').set(as('tester'));
    const other = await request(app).get('/api/payments/pricing/premium').set(as('someone'));

    expect(tester.body.data.testPayments).toBe(true);
    expect(other.body.data.testPayments).toBe(false);
  });

  it('refuses anyone else, and writes nothing', async () => {
    const res = await start('someone', 'success');

    expect(res.status).toBe(403);
    expect(table(Collections.ORDERS).size).toBe(0);
  });

  it('grants Premium when the payment succeeds', async () => {
    const started = await start('tester', 'success');
    expect(started.status).toBe(201);
    const { reference, paymentUrl } = started.body.data;
    expect(paymentUrl).toBe(`/app/payment/callback?reference=${reference}`);

    const result = await verify('tester', reference);

    expect(result.body.data).toMatchObject({ status: 'completed', kind: 'premium', isTest: true });
    expect(table(Collections.USERS).get('tester')).toMatchObject({ premiumPlan: 'monthly' });
  });

  it.each([
    ['declined', 'cancelled'],
    ['pending', 'pending'],
  ])('grants nothing when the payment is %s', async (outcome, status) => {
    const started = await start('tester', outcome);

    const result = await verify('tester', started.body.data.reference);

    expect(result.body.data.status).toBe(status);
    expect(table(Collections.USERS).has('tester')).toBe(false);
  });
});
