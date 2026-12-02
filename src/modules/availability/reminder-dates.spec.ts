import {
  isLastSundayOfMonth,
  monthOf,
  nextMonthBounds,
} from './reminder-dates';

const on = (yyyy: number, mm: number, dd: number): Date =>
  new Date(Date.UTC(yyyy, mm - 1, dd));

describe('isLastSundayOfMonth', () => {
  // December 2026: Sundays fall on the 6th, 13th, 20th and 27th.
  it('is true only on the final Sunday', () => {
    expect(isLastSundayOfMonth(on(2026, 12, 27))).toBe(true);
    expect(isLastSundayOfMonth(on(2026, 12, 20))).toBe(false);
    expect(isLastSundayOfMonth(on(2026, 12, 6))).toBe(false);
  });

  it('is false on any other weekday, last week or not', () => {
    expect(isLastSundayOfMonth(on(2026, 12, 28))).toBe(false);
    expect(isLastSundayOfMonth(on(2026, 12, 31))).toBe(false);
  });

  // February 2027 starts on a Monday and ends on a Sunday — the 28th is both
  // the last Sunday and the last day, which is where an off-by-one would show.
  it('handles a month that ends on a Sunday', () => {
    expect(isLastSundayOfMonth(on(2027, 2, 28))).toBe(true);
    expect(isLastSundayOfMonth(on(2027, 2, 21))).toBe(false);
  });
});

describe('nextMonthBounds', () => {
  it('spans the whole following month', () => {
    const { monthStart, monthEnd } = nextMonthBounds(on(2026, 12, 27));
    expect(monthStart).toEqual(on(2027, 1, 1));
    expect(monthEnd).toEqual(on(2027, 1, 31));
  });

  it('rolls December into January of the next year', () => {
    expect(nextMonthBounds(on(2026, 12, 1)).monthStart.getUTCFullYear()).toBe(
      2027,
    );
  });

  it('gets February right in a leap year and out of one', () => {
    expect(nextMonthBounds(on(2027, 1, 31)).monthEnd).toEqual(on(2027, 2, 28));
    expect(nextMonthBounds(on(2028, 1, 31)).monthEnd).toEqual(on(2028, 2, 29));
  });
});

describe('monthOf', () => {
  it('names the month and year', () => {
    expect(monthOf(on(2027, 1, 1))).toBe('January 2027');
    expect(monthOf(on(2026, 12, 31))).toBe('December 2026');
  });
});
