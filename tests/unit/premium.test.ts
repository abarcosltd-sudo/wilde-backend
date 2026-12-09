jest.mock('@/config/firebase', () => ({ adminDb: jest.fn() }));

import { adminDb } from '@/config/firebase';
import { extendPremium, isPremiumActive, FREE_PROMPTS_PER_DAY } from '@/services/premium/premium';
import { quotaDay, reservePrompt } from '@/services/premium/promptQuota';

const NOW = new Date('2026-03-10T12:00:00Z');
const stamp = (iso: string) => ({ toDate: () => new Date(iso) });

describe('isPremiumActive', () => {
  it('is true while a plan has time left, and false after', () => {
    expect(isPremiumActive({ premiumUntil: stamp('2026-03-11T00:00:00Z') }, NOW)).toBe(true);
    expect(isPremiumActive({ premiumUntil: stamp('2026-03-09T00:00:00Z') }, NOW)).toBe(false);
  });

  it('never lapses for the old one-off purchase', () => {
    expect(isPremiumActive({ isPremium: true }, NOW)).toBe(true);
  });

  it('is false for a free or missing profile', () => {
    expect(isPremiumActive({ isPremium: false }, NOW)).toBe(false);
    expect(isPremiumActive(undefined, NOW)).toBe(false);
  });
});

describe('extendPremium', () => {
  it('adds to unused time rather than overwriting it', () => {
    const user = { premiumUntil: stamp('2026-03-20T12:00:00Z') };
    expect(extendPremium(user, 'monthly', NOW).toISOString()).toBe('2026-04-20T12:00:00.000Z');
  });

  it('starts from today once a plan has lapsed', () => {
    const user = { premiumUntil: stamp('2026-01-01T12:00:00Z') };
    expect(extendPremium(user, 'yearly', NOW).toISOString()).toBe('2027-03-10T12:00:00.000Z');
  });
});

describe('quotaDay', () => {
  it('rolls over at midnight in Lagos, not UTC', () => {
    expect(quotaDay(new Date('2026-03-10T22:59:00Z'))).toBe('2026-03-10');
    expect(quotaDay(new Date('2026-03-10T23:00:00Z'))).toBe('2026-03-11');
  });
});

describe('reservePrompt', () => {
  const ORIGINAL = process.env.PREMIUM_LIMITS_ENABLED;
  const writes: unknown[] = [];

  const useDb = (user: Record<string, unknown>, used: number, day = quotaDay()) => {
    (adminDb as jest.Mock).mockReturnValue({
      collection: () => ({ doc: () => ({ get: async () => ({ data: () => user }) }) }),
      runTransaction: async (fn: (t: unknown) => Promise<unknown>) => fn({
        get: async () => ({ data: () => ({ day, count: used }) }),
        set: (_ref: unknown, data: unknown) => { writes.push(data); },
      }),
    });
  };

  beforeEach(() => { writes.length = 0; process.env.PREMIUM_LIMITS_ENABLED = 'true'; });
  afterAll(() => {
    if (ORIGINAL === undefined) delete process.env.PREMIUM_LIMITS_ENABLED;
    else process.env.PREMIUM_LIMITS_ENABLED = ORIGINAL;
  });

  it('counts a free prompt', async () => {
    useDb({}, 2);
    await reservePrompt('u1');
    expect(writes).toEqual([{ day: quotaDay(), count: 3 }]);
  });

  it('refuses once the day is used up', async () => {
    useDb({}, FREE_PROMPTS_PER_DAY);
    await expect(reservePrompt('u1')).rejects.toMatchObject({ code: 'AI_DAILY_LIMIT', statusCode: 429 });
  });

  it('starts again on a new day', async () => {
    useDb({}, FREE_PROMPTS_PER_DAY, '2000-01-01');
    await reservePrompt('u1');
    expect(writes).toEqual([{ day: quotaDay(), count: 1 }]);
  });

  it('does not count a Premium member', async () => {
    useDb({ isPremium: true }, FREE_PROMPTS_PER_DAY);
    await reservePrompt('u1');
    expect(writes).toHaveLength(0);
  });

  it('does nothing while the limits are switched off', async () => {
    delete process.env.PREMIUM_LIMITS_ENABLED;
    (adminDb as jest.Mock).mockImplementation(() => { throw new Error('should not be read'); });
    await expect(reservePrompt('u1')).resolves.toBeDefined();
  });
});
