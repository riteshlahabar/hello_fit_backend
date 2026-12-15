import { addCalendarDays, calendarWeekday } from '../../common/dates/calendar';

export interface PackageShape {
  sessionCount: number;
  freeSessionCount: number;
  allowedWeekdays: number[];
}

/**
 * The weekdays a package runs on: what the customer asked for, else what the
 * package allows, else the weekday of its first session.
 */
export function packageWeekdays(
  first: Date,
  pkg: PackageShape,
  asked?: number[],
): number[] {
  if (asked && asked.length > 0) return asked;
  if (pkg.allowedWeekdays.length > 0) return pkg.allowedWeekdays;
  return [calendarWeekday(first)];
}

/**
 * Every session's calendar day, from the first one on. No package is one
 * session. Shared by the booking and by the dates the calendar offers, so
 * the two cannot plan a package differently.
 */
export function sessionDays(
  first: Date,
  pkg: PackageShape | null,
  asked?: number[],
): Date[] {
  if (!pkg) return [first];

  const weekdays = packageWeekdays(first, pkg, asked);
  // Paid sessions plus the free ones the package throws in — a free session
  // is still delivered, so it needs a date like any other.
  const total = pkg.sessionCount + pkg.freeSessionCount;
  const days: Date[] = [];
  let cursor = first;

  // Bounded so a bad weekday list cannot loop forever.
  for (let guard = 0; days.length < total && guard < 400; guard += 1) {
    if (weekdays.includes(calendarWeekday(cursor))) days.push(cursor);
    cursor = addCalendarDays(cursor, 1);
  }

  return days;
}
