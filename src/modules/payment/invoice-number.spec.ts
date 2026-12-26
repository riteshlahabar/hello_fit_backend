import { financialYearOf } from './invoice-number';

describe('financialYearOf', () => {
  it.each([
    // 1 April begins in India at 18:30 UTC the day before.
    ['2027-03-31T18:29:59Z', '2026-27'],
    ['2027-03-31T18:30:00Z', '2027-28'],
    ['2026-12-26T00:00:00Z', '2026-27'],
    ['2099-06-01T00:00:00Z', '2099-00'],
  ])('%s is in %s', (at, year) => {
    expect(financialYearOf(new Date(at))).toBe(year);
  });
});
