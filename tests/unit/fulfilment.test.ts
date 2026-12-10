jest.mock('@/config/firebase', () => ({ adminDb: jest.fn() }));
jest.mock('firebase-admin', () => ({
  __esModule: true,
  default: {
    firestore: {
      FieldValue: {
        serverTimestamp: () => '<server-timestamp>',
        increment: (by: number) => ({ increment: by }),
      },
      Timestamp: { fromDate: (date: Date) => date },
    },
  },
}));

import { adminDb } from '@/config/firebase';
import { Collections } from '@/services/firebase/firestore.service';
import { fulfilOrder } from '@/services/payment/fulfilment.service';
import { ProviderTransaction } from '@/services/payment/paystack.service';

type Doc = Record<string, unknown>;

/**
 * Stands in for the Admin SDK: the reference lookup, a transaction whose `get`
 * returns the same order, and the collections fulfilment writes to. Records
 * every write so a test can assert that a second callback performs none.
 */
const useDb = (order: Doc | null) => {
  const updates: Doc[] = [];
  const sets: { path: string; data: Doc }[] = [];
  const added: { collection: string; data: Doc }[] = [];

  const orderRef = { id: 'order1', path: 'Orders/order1' };

  const orderQuery: Record<string, unknown> = {
    where: () => orderQuery,
    limit: () => orderQuery,
    get: async () => (order
      ? { empty: false, docs: [{ id: 'order1', ref: orderRef, data: () => order }] }
      : { empty: true, docs: [] }),
  };

  const emptyQuery: Record<string, unknown> = {
    where: () => emptyQuery,
    limit: () => emptyQuery,
    get: async () => ({ empty: true, docs: [] }),
  };

  (adminDb as jest.Mock).mockReturnValue({
    collection: (name: string) => {
      if (name === Collections.ORDERS) return orderQuery;
      if (name === Collections.PAYMENTS) return emptyQuery;
      return {
        doc: (id: string) => ({ path: `${name}/${id}` }),
        add: async (data: Doc) => { added.push({ collection: name, data }); return { id: 'new' }; },
      };
    },
    runTransaction: async (fn: (t: unknown) => Promise<unknown>) => fn({
      get: async () => ({ exists: true, data: () => order }),
      update: (_ref: unknown, data: Doc) => { updates.push(data); },
      set: (ref: { path: string }, data: Doc) => { sets.push({ path: ref.path, data }); },
    }),
  });

  return { updates, sets, added };
};

const paid = (overrides: Partial<ProviderTransaction> = {}): ProviderTransaction => ({
  status: 'success', reference: 'wilde_ref', amount: 500, currency: 'NGN', ...overrides,
});

const order = (overrides: Doc = {}): Doc => ({
  buyerId: 'buyer', sellerId: 'seller', amount: 500, currency: 'NGN',
  status: 'pending', kind: 'work', workId: 'w1', description: 'Unlock "A Work"',
  ...overrides,
});

afterEach(() => jest.clearAllMocks());

describe('fulfilOrder — settlement status by kind', () => {
  it('completes a work purchase, since the unlock is immediate', async () => {
    const db = useDb(order());

    const result = await fulfilOrder('wilde_ref', paid());

    expect(result).toMatchObject({ status: 'completed', alreadyFulfilled: false });
    expect(db.updates[0]).toMatchObject({ status: 'completed' });
  });

  it('leaves a service purchase active, because the seller still owes the work', async () => {
    const db = useDb(order({ kind: 'listing', workId: null, listingId: 'l1' }));

    const result = await fulfilOrder('wilde_ref', paid());

    expect(result).toMatchObject({ status: 'active', alreadyFulfilled: false });
    expect(db.updates[0]).toMatchObject({ status: 'active' });
  });

  it('credits the seller and notifies them', async () => {
    const db = useDb(order());

    await fulfilOrder('wilde_ref', paid());

    expect(db.sets).toEqual([expect.objectContaining({
      path: `${Collections.USERS}/seller`,
      data: expect.objectContaining({ totalSales: { increment: 500 } }),
    })]);
    expect(db.added[0].collection).toBe(Collections.NOTIFICATIONS);
  });

  it.each([['monthly', 28, 31], ['yearly', 365, 366]])(
    'gives a %s plan the matching time', async (plan, min, max) => {
      const db = useDb(order({ kind: 'premium', plan, sellerId: 'platform', workId: null }));

      await fulfilOrder('wilde_ref', paid());

      expect(db.sets).toHaveLength(1);
      expect(db.sets[0].data).toMatchObject({ premiumPlan: plan });
      expect(db.sets[0].data).not.toHaveProperty('isPremium');
      const days = ((db.sets[0].data.premiumUntil as Date).getTime() - Date.now()) / 86_400_000;
      expect(days).toBeGreaterThan(min - 0.1);
      expect(days).toBeLessThanOrEqual(max);
    });

  // A checkout started before plans existed was sold as a one-off.
  it('applies premium to the buyer rather than crediting a seller', async () => {
    const db = useDb(order({ kind: 'premium', sellerId: 'platform', workId: null }));

    await fulfilOrder('wilde_ref', paid());

    expect(db.sets).toEqual([expect.objectContaining({
      path: `${Collections.USERS}/buyer`,
      data: expect.objectContaining({ isPremium: true }),
    })]);
    // Nobody to tell: premium is bought from the platform.
    expect(db.added).toHaveLength(0);
  });
});

describe('fulfilOrder — idempotency', () => {
  // The webhook and the buyer's own verify call routinely race. Before `active`
  // counted as settled, the second one fell through and credited the seller
  // twice for the same service order.
  it('does nothing for a service order already active', async () => {
    const db = useDb(order({ kind: 'listing', status: 'active' }));

    const result = await fulfilOrder('wilde_ref', paid());

    expect(result).toMatchObject({ status: 'active', alreadyFulfilled: true });
    expect(db.updates).toHaveLength(0);
    expect(db.sets).toHaveLength(0);
    expect(db.added).toHaveLength(0);
  });

  it('does nothing for an order already completed', async () => {
    const db = useDb(order({ status: 'completed' }));

    const result = await fulfilOrder('wilde_ref', paid());

    expect(result).toMatchObject({ status: 'completed', alreadyFulfilled: true });
    expect(db.updates).toHaveLength(0);
    expect(db.sets).toHaveLength(0);
  });

  it('returns null for a reference it never issued', async () => {
    useDb(null);
    await expect(fulfilOrder('unknown_ref', paid())).resolves.toBeNull();
  });
});

describe('fulfilOrder — unhappy transactions', () => {
  it('flags an underpayment as disputed and unlocks nothing', async () => {
    const db = useDb(order());

    const result = await fulfilOrder('wilde_ref', paid({ amount: 100 }));

    expect(result).toMatchObject({ status: 'disputed' });
    expect(db.updates[0]).toMatchObject({ status: 'disputed' });
    expect(db.sets).toHaveLength(0);
  });

  it('flags a currency mismatch as disputed', async () => {
    useDb(order());
    await expect(fulfilOrder('wilde_ref', paid({ currency: 'USD' })))
      .resolves.toMatchObject({ status: 'disputed' });
  });

  it('allows an overpayment through rather than withholding what was bought', async () => {
    useDb(order());
    await expect(fulfilOrder('wilde_ref', paid({ amount: 900 })))
      .resolves.toMatchObject({ status: 'completed' });
  });

  it('cancels on a failed transaction', async () => {
    const db = useDb(order());

    const result = await fulfilOrder('wilde_ref', paid({ status: 'failed' }));

    expect(result).toMatchObject({ status: 'cancelled' });
    expect(db.sets).toHaveLength(0);
  });

  // A transfer awaiting bank confirmation: cancelling would abandon a payment
  // that is about to succeed.
  it('leaves a pending transaction untouched', async () => {
    const db = useDb(order());

    const result = await fulfilOrder('wilde_ref', paid({ status: 'pending' }));

    expect(result).toMatchObject({ status: 'pending' });
    expect(db.updates).toHaveLength(0);
  });
});

describe('fulfilOrder — test payments', () => {
  it('grants the purchase but pays the seller nothing and sends no sale notice', async () => {
    const db = useDb(order({ isTest: true }));

    const result = await fulfilOrder('wilde_ref', paid());

    expect(result).toMatchObject({ status: 'completed' });
    expect(db.sets).toHaveLength(0);
    expect(db.added).toHaveLength(0);
  });
});
