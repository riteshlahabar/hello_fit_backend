import { startsForAllDays } from '../availability/slot-days';
import { sessionDays } from './package-days';

const day = (d: number) => new Date(Date.UTC(2026, 11, d));
const pack = (over = {}) => ({
  sessionCount: 1,
  freeSessionCount: 1,
  allowedWeekdays: [] as number[],
  ...over,
});
const days = (rows: Date[]) => rows.map((row) => row.getUTCDate());

describe('sessionDays', () => {
  it('is one day without a package', () => {
    expect(sessionDays(day(16), null)).toEqual([day(16)]);
  });

  it('repeats weekly, free sessions included', () => {
    expect(days(sessionDays(day(16), pack()))).toEqual([16, 23]);
  });

  it('runs on the weekdays the package allows', () => {
    const daily = pack({ sessionCount: 3, allowedWeekdays: [1, 2, 3, 4, 5, 6] });
    // 18-12-2026 is a Friday; the 20th is a Sunday and is skipped.
    expect(days(sessionDays(day(18), daily))).toEqual([18, 19, 21, 22]);
  });
});

describe('startsForAllDays', () => {
  const slot = (hour: number) => ({ fromMinute: hour * 60, toMinute: hour * 60 + 60 });
  const teacher = (date: Date) =>
    date.getUTCDate() === 16 ? [slot(10), slot(12)] : date.getUTCDate() === 23 ? [slot(12)] : [];

  it('keeps only the starts every day can take', () => {
    expect(startsForAllDays(teacher, [day(16), day(23)])).toEqual([slot(12)]);
  });

  it('offers nothing when a later day is not published', () => {
    expect(startsForAllDays(teacher, [day(16), day(30)])).toEqual([]);
  });
});
