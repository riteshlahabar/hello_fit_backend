import { discountShares, paidSessionValue } from './discount-share';
import { splitSessionValues } from './pricing.calculator';

const paise = (rupees: number) => Math.round(rupees * 100);
const sum = (values: number[]) =>
  values.reduce((total, value) => total + paise(value), 0);

describe('spreading a coupon over the sessions', () => {
  it('leaves a booking without a coupon alone', () => {
    expect(discountShares([799], 0)).toEqual([0]);
    expect(discountShares([500, 500], 0)).toEqual([0, 0]);
  });

  it('takes the whole discount off a single session', () => {
    expect(discountShares([799], 200)).toEqual([200]);
  });

  it('adds up to the discount exactly when it does not divide', () => {
    const shares = discountShares([500, 500, 500], 100);
    expect(shares).toEqual([33.33, 33.33, 33.34]);
    expect(sum(shares)).toBe(10_000);
  });

  it('gives a free session no share', () => {
    expect(discountShares([500, 0], 100)).toEqual([100, 0]);
    expect(discountShares([0, 0], 100)).toEqual([0, 0]);
  });

  it('stops at the value of the sessions when add-ons were discounted', () => {
    expect(discountShares([100, 100], 250)).toEqual([100, 100]);
  });

  it('is exact and never exceeds a session, whatever the amounts', () => {
    for (let n = 1; n <= 60; n += 1) {
      for (const gross of [1, 99.99, 799, 12_345.67, 99_999.99]) {
        for (const part of [0.0001, 0.1, 0.3333, 0.5, 0.9999, 1]) {
          const values = splitSessionValues(gross, n, 1);
          const discount = Math.round(gross * part * 100) / 100;
          const shares = discountShares(values, discount);

          expect(sum(shares)).toBe(paise(discount));
          shares.forEach((share, index) => {
            expect(share).toBeGreaterThanOrEqual(0);
            expect(paise(share)).toBeLessThanOrEqual(paise(values[index]));
          });
        }
      }
    }
  });
});

describe('what the customer paid for one session', () => {
  const booking = {
    discount: 100,
    sessions: ['a', 'b', 'c'].map((id) => ({ id, sessionValue: 500 })),
  };

  it('is the value less its share', () => {
    expect(paidSessionValue('a', booking)).toBe(466.67);
    expect(paidSessionValue('c', booking)).toBe(466.66);
  });

  it('is the full value without a coupon', () => {
    expect(paidSessionValue('b', { ...booking, discount: 0 })).toBe(500);
  });

  it('is nothing for a session of another booking', () => {
    expect(paidSessionValue('x', booking)).toBe(0);
  });
});
