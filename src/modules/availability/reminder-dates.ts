/**
 * The three date questions the Sunday reminder asks, kept pure so they are
 * testable without a scheduler or a clock.
 *
 * Everything here reads and builds **UTC** parts, because a calendar day in
 * this schema is stored at UTC midnight — `common/dates/calendar.ts` explains
 * why, and mixing in a local-zone `new Date(y, m, d)` is the exact bug that
 * file exists to prevent.
 */

const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
] as const;

/** `December 2026` — for the reminder's own copy, not for a date field. */
export function monthOf(date: Date): string {
  return `${MONTHS[date.getUTCMonth()]} ${date.getUTCFullYear()}`;
}

/**
 * Is this the last Sunday of its month?
 *
 * The monthly reminder rides the weekly firing rather than having a cron of
 * its own, so this is what separates them. Adding seven days and landing in a
 * different month is the whole test — no month-length table.
 */
export function isLastSundayOfMonth(date: Date): boolean {
  if (date.getUTCDay() !== 0) return false;

  const nextWeek = new Date(date.getTime());
  nextWeek.setUTCDate(nextWeek.getUTCDate() + 7);

  return nextWeek.getUTCMonth() !== date.getUTCMonth();
}

/**
 * First and last calendar day of the month **after** the one `date` is in.
 *
 * The monthly reminder is about the month ahead: sent on the last Sunday, a
 * reminder for the current month would be asking about days already gone.
 */
export function nextMonthBounds(date: Date): {
  monthStart: Date;
  monthEnd: Date;
} {
  const year = date.getUTCFullYear();
  const month = date.getUTCMonth() + 1;

  return {
    monthStart: new Date(Date.UTC(year, month, 1)),
    // Day 0 of the following month is the last day of this one, and Date.UTC
    // rolls December + 1 into January of the next year on its own.
    monthEnd: new Date(Date.UTC(year, month + 1, 0)),
  };
}
