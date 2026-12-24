import { DEFAULT_SETTINGS } from '../settings/settings.defaults';
import { paidForSession, paidShares, toPaise } from './paid-share';
import { quote, splitSessionValues } from './pricing.calculator';

const sum = (rupees: number[]) =>
  rupees.reduce((total, value) => total + toPaise(value), 0) / 100;

/** The shares of a real quote, the way a booking is made. */
function sharesOf(
  input: Omit<Parameters<typeof quote>[0], 'addons'> & { addon?: number },
  free = 0,
) {
  const { addon, ...rest } = input;
  const bill = quote(
    {
      ...rest,
      addons: addon ? [{ addonId: 'a', quantity: 1, unitPrice: addon }] : [],
    },
    { ...DEFAULT_SETTINGS.payment, taxPercent: 18 },
  );
  const values = splitSessionValues(bill.grossAmount, rest.sessionCount, free);
  return { paid: bill.payable, shares: paidShares(values, bill.payable) };
}

describe('paidShares', () => {
  it('gives a single session everything that was paid, GST included', () => {
    expect(sharesOf({ unitPrice: 800, sessionCount: 1 }).shares).toEqual([944]);
  });

  it('takes the coupon off before the GST', () => {
    expect(
      sharesOf({ unitPrice: 800, sessionCount: 1, discount: 200 }).shares,
    ).toEqual([708]);
  });

  it('puts the paise left over on the first session', () => {
    const { paid, shares } = sharesOf({
      unitPrice: 800,
      sessionCount: 3,
      discount: 200,
    });
    expect(paid).toBe(2596);
    expect(shares).toEqual([865.34, 865.33, 865.33]);
    expect(sum(shares)).toBe(paid);
  });

  it('shares the add-ons and their GST too', () => {
    const { paid, shares } = sharesOf({
      unitPrice: 500,
      sessionCount: 2,
      addon: 150,
    });
    expect(paid).toBe(1357);
    expect(shares).toEqual([678.5, 678.5]);
  });

  it('gives a free session nothing', () => {
    expect(sharesOf({ unitPrice: 499, sessionCount: 1 }, 1).shares).toEqual([
      588.82, 0,
    ]);
    expect(paidShares([0, 500], 590)).toEqual([0, 590]);
  });

  it('shares equally when only add-ons cost anything', () => {
    expect(paidShares([0, 0, 0], 100)).toEqual([33.34, 33.33, 33.33]);
  });

  it('is all zero when nothing was paid or there is no session', () => {
    expect(paidShares([500, 500], 0)).toEqual([0, 0]);
    expect(paidShares([], 100)).toEqual([]);
  });

  it('adds up to the paisa for odd amounts, package lengths and coupons', () => {
    for (const unitPrice of [0.01, 1, 333.33, 799.99, 12_345.67]) {
      for (const sessionCount of [1, 2, 3, 7, 12, 90]) {
        for (const discount of [0, 0.01, 33.33, 200]) {
          for (const addon of [0, 99.95]) {
            const { paid, shares } = sharesOf(
              { unitPrice, sessionCount, discount, addon },
              2,
            );
            expect(sum(shares)).toBe(paid);
            expect(Math.min(...shares)).toBeGreaterThanOrEqual(0);
          }
        }
      }
    }
  });
});

describe('paidForSession', () => {
  const booking = {
    payable: 1652,
    sessions: ['a', 'b', 'c'].map((id) => ({ id, sessionValue: 500 })),
  };

  it('finds the session its own share', () => {
    expect(paidForSession('a', booking)).toBe(550.68);
    expect(paidForSession('c', booking)).toBe(550.66);
  });

  it('is 0 for a session of another booking', () => {
    expect(paidForSession('x', booking)).toBe(0);
  });
});
