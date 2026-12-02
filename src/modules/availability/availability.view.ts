import {
  addCalendarDays,
  calendarDaysBetween,
  calendarWeekday,
} from '../../common/dates/calendar';
import { formatClock } from '../../common/dates/clock';
import { formatDate, formatDateOrNull, formatWeekday } from '../../common/dates/format';

export interface RuleRow {
  rangeId: string;
  weekday: number;
  startMinute: number;
  endMinute: number;
  effectiveFrom: Date;
  effectiveTo: Date | null;
}

export interface RangeView {
  rangeId: string;
  /** `dd-mm-yyyy`, hard rule 4. */
  fromDate: string;
  /** Null only for the legacy open-ended rows seeded before 02-12-2026. */
  toDate: string | null;
  weekdays: number[];
  /** `Mon`, `Tue` … so the screen does not map 0-6 to names itself. */
  weekdayLabels: string[];
  slots: {
    startMinute: number;
    endMinute: number;
    startTime: string;
    endTime: string;
  }[];
}

/**
 * Rows back into the ranges they were saved as.
 *
 * One save wrote `weekdays x slots` rows sharing a `rangeId`, so the inverse
 * is a group-by on that id. The weekday and slot lists are rebuilt as sets —
 * every row of a range carries the same slot list, so reading them off the
 * rows is lossless and no extra table is needed.
 */
export function toRangeViews(rows: RuleRow[]): RangeView[] {
  const byRange = new Map<string, RuleRow[]>();

  for (const row of rows) {
    const existing = byRange.get(row.rangeId);
    if (existing) existing.push(row);
    else byRange.set(row.rangeId, [row]);
  }

  return [...byRange.values()]
    .map(toRangeView)
    .sort((a, b) => a.fromDate.localeCompare(b.fromDate));
}

function toRangeView(rows: RuleRow[]): RangeView {
  const first = rows[0];
  const weekdays = [...new Set(rows.map((row) => row.weekday))].sort(
    (a, b) => a - b,
  );

  const slots = [
    ...new Map(
      rows.map((row) => [
        `${row.startMinute}-${row.endMinute}`,
        { startMinute: row.startMinute, endMinute: row.endMinute },
      ]),
    ).values(),
  ].sort((a, b) => a.startMinute - b.startMinute);

  return {
    rangeId: first.rangeId,
    fromDate: formatDate(first.effectiveFrom),
    toDate: formatDateOrNull(first.effectiveTo),
    weekdays,
    weekdayLabels: weekdays.map(labelOfWeekday),
    slots: slots.map((slot) => ({
      ...slot,
      startTime: formatClock(slot.startMinute),
      endTime: formatClock(slot.endMinute),
    })),
  };
}

/**
 * Every day in a span that a saved range actually covers — the green
 * dots page 67's calendar draws.
 *
 * Computed here rather than in Flutter and in React and again in Next: "is
 * this day covered" is the same rule `findSlots` applies, and three
 * reimplementations would be three chances to disagree with the booking grid.
 */
export function coveredDaysBetween(
  rows: RuleRow[],
  spanStart: Date,
  spanEnd: Date,
): string[] {
  const days: string[] = [];
  const span = calendarDaysBetween(spanStart, spanEnd);

  for (let offset = 0; offset <= span; offset += 1) {
    const day = addCalendarDays(spanStart, offset);
    const weekday = calendarWeekday(day);

    const covered = rows.some(
      (row) =>
        row.weekday === weekday &&
        calendarDaysBetween(row.effectiveFrom, day) >= 0 &&
        (row.effectiveTo === null ||
          calendarDaysBetween(day, row.effectiveTo) >= 0),
    );

    if (covered) days.push(formatDate(day));
  }

  return days;
}

function labelOfWeekday(weekday: number): string {
  // formatWeekday reads a Date's UTC day, so any UTC date with this weekday
  // gives the right name. 04-01-1970 was a Sunday, so weekday 0 lands there.
  return formatWeekday(new Date(Date.UTC(1970, 0, 4 + weekday)));
}
