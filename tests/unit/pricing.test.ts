jest.mock('@/config/firebase', () => ({ adminDb: jest.fn() }));

import { adminDb } from '@/config/firebase';
import { Collections } from '@/services/firebase/firestore.service';
import { resolvePurchase } from '@/services/payment/pricing.service';

type Store = Record<string, Record<string, unknown>>;

interface Fixture {
  users?: Store;
  works?: Store;
  listings?: Store;
  /** Whether the "already bought" lookup finds a completed order. */
  hasCompletedOrder?: boolean;
}

/**
 * Minimal stand-in for the Admin SDK: enough of `collection().doc().get()` and
 * the chained `where().limit().get()` for pricing to run without credentials.
 */
const useDb = (fixture: Fixture = {}) => {
  const docIn = (store: Store = {}) => (id: string) => ({
    get: async () => ({ exists: id in store, data: () => store[id] }),
  });

  const orderQuery: Record<string, unknown> = {
    where: () => orderQuery,
    limit: () => orderQuery,
    get: async () => ({ empty: !fixture.hasCompletedOrder }),
  };

  (adminDb as jest.Mock).mockReturnValue({
    collection: (name: string) => {
      switch (name) {
        case Collections.ORDERS:               return orderQuery;
        case Collections.USERS:                return { doc: docIn(fixture.users) };
        case Collections.WORKS:                return { doc: docIn(fixture.works) };
        case Collections.GHOSTWRITER_LISTINGS: return { doc: docIn(fixture.listings) };
        default: throw new Error(`Unexpected collection: ${name}`);
      }
    },
  });
};

const expectCode = (promise: Promise<unknown>, code: string) =>
  expect(promise).rejects.toMatchObject({ code });

const PRICE_VARS = ['PREMIUM_MONTHLY_PRICE_NGN', 'PREMIUM_YEARLY_PRICE_NGN'] as const;
const ORIGINAL = PRICE_VARS.map(name => process.env[name]);

beforeEach(() => PRICE_VARS.forEach(name => { delete process.env[name]; }));

afterEach(() => {
  PRICE_VARS.forEach((name, i) => {
    if (ORIGINAL[i] === undefined) delete process.env[name];
    else process.env[name] = ORIGINAL[i];
  });
  jest.clearAllMocks();
});

const buy = (plan: 'monthly' | 'yearly' = 'monthly') =>
  resolvePurchase('premium', undefined, 'u1', plan);

describe('resolvePurchase — premium', () => {
  it.each([['monthly', 10000], ['yearly', 99000]] as const)(
    'charges the %s price', async (plan, amount) => {
      useDb({ users: {} });
      await expect(buy(plan)).resolves.toMatchObject({ kind: 'premium', plan, amount, currency: 'NGN' });
    });

  it('refuses a buyer who already has Premium for good', async () => {
    useDb({ users: { u1: { isPremium: true } } });
    await expectCode(buy(), 'ALREADY_PREMIUM');
  });

  it('lets a member on a plan pay again to extend it', async () => {
    useDb({ users: { u1: { premiumUntil: new Date(Date.now() + 86_400_000) } } });
    await expect(buy()).resolves.toMatchObject({ amount: 10000 });
  });

  it('uses the configured price', async () => {
    process.env.PREMIUM_MONTHLY_PRICE_NGN = '4500';
    useDb({ users: {} });
    await expect(buy()).resolves.toMatchObject({ amount: 4500 });
  });

  // NaN loses every comparison, so without an explicit check this reached the
  // provider as `amount: NaN`.
  it('refuses a non-numeric configured price instead of charging NaN', async () => {
    process.env.PREMIUM_MONTHLY_PRICE_NGN = 'not-a-number';
    useDb({ users: {} });
    await expectCode(buy(), 'PRICING_MISCONFIGURED');
  });

  it('refuses a configured price below the card minimum', async () => {
    process.env.PREMIUM_YEARLY_PRICE_NGN = '50';
    useDb({ users: {} });
    await expectCode(buy('yearly'), 'BELOW_MINIMUM');
  });
});

describe('resolvePurchase — work', () => {
  const work = { authorId: 'author', title: 'A Work', price: 500, currency: 'NGN' };

  it('resolves the price and seller from the document', async () => {
    useDb({ works: { w1: work } });
    await expect(resolvePurchase('work', 'w1', 'buyer')).resolves.toMatchObject({
      amount: 500, currency: 'NGN', sellerId: 'author',
    });
  });

  it('refuses a corrupt price rather than charging NaN', async () => {
    useDb({ works: { w1: { ...work, price: 'abc' } } });
    await expectCode(resolvePurchase('work', 'w1', 'buyer'), 'INVALID_PRICE');
  });

  it('refuses a work priced below the card minimum', async () => {
    useDb({ works: { w1: { ...work, price: 50 } } });
    await expectCode(resolvePurchase('work', 'w1', 'buyer'), 'BELOW_MINIMUM');
  });

  it('refuses a second purchase of the same work', async () => {
    useDb({ works: { w1: work }, hasCompletedOrder: true });
    await expectCode(resolvePurchase('work', 'w1', 'buyer'), 'ALREADY_PURCHASED');
  });

  it('refuses the author buying their own work', async () => {
    useDb({ works: { w1: work } });
    await expect(resolvePurchase('work', 'w1', 'author')).rejects.toThrow(/already own/i);
  });

  it('refuses a free work', async () => {
    useDb({ works: { w1: { ...work, price: 0 } } });
    await expect(resolvePurchase('work', 'w1', 'buyer')).rejects.toThrow(/not for sale/i);
  });
});

describe('resolvePurchase — listing', () => {
  const listing = { userId: 'seller', title: 'Ghostwriting', pricePerProject: 20000, currency: 'NGN', isActive: true };

  it('resolves the price and seller from the document', async () => {
    useDb({ listings: { l1: listing } });
    await expect(resolvePurchase('listing', 'l1', 'buyer')).resolves.toMatchObject({
      amount: 20000, sellerId: 'seller',
    });
  });

  it('refuses a corrupt price rather than charging NaN', async () => {
    useDb({ listings: { l1: { ...listing, pricePerProject: null, } } });
    await expect(resolvePurchase('listing', 'l1', 'buyer')).rejects.toThrow();
  });

  it('refuses an inactive listing', async () => {
    useDb({ listings: { l1: { ...listing, isActive: false } } });
    await expect(resolvePurchase('listing', 'l1', 'buyer')).rejects.toThrow(/no longer available/i);
  });

  // Unlike a work, a service is per-project and may legitimately be bought
  // again, so a prior completed order must not block it.
  it('allows a repeat purchase of the same listing', async () => {
    useDb({ listings: { l1: listing }, hasCompletedOrder: true });
    await expect(resolvePurchase('listing', 'l1', 'buyer')).resolves.toMatchObject({
      amount: 20000,
    });
  });
});
