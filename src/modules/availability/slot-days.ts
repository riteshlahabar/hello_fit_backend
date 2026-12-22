import { calendarWeekday } from '../../common/dates/calendar';
import type { SchedulingPolicy } from '../settings/settings.defaults';
import { openBandsFor } from './default-window';
import { sessionGapOf } from './session-gap';
import {
  computeSlots,
  formatMinute,
  type Slot,
  type TimeBand,
} from './slot.calculator';

/** One teacher's rows over a date range, as `SlotDaysService` reads them. */
export interface TeacherRows {
  dailySessionCap: number;
  sessionGapMin: number | null;
  availabilityRules: Array<
    TimeBand & { weekday: number; effectiveFrom: Date; effectiveTo: Date | null }
  >;
  availabilityOverrides: Array<{
    date: Date;
    startMinute: number | null;
    endMinute: number | null;
    isBlocked: boolean;
  }>;
  leaves: Array<{ fromDate: Date; toDate: Date }>;
  bookingSessions: Array<{
    sessionDate: Date;
    fromMinute: number;
    toMinute: number;
  }>;
}

export interface SlotOption {
  fromMinute: number;
  toMinute: number;
  fromTime: string;
  toTime: string;
  /** Teachers who can take this slot, best-effort count for the UI. */
  availableInstructors: number;
}

/** One teacher's free slots on any day of the range that was loaded. */
export type TeacherDays = (day: Date) => Slot[];

/** Answers are kept per day: a package asks for the same day many times. */
export function teacherDays(
  rows: TeacherRows,
  durationMin: number,
  holidays: Date[],
  policy: SchedulingPolicy,
): TeacherDays {
  const closed = new Set(holidays.map((day) => day.getTime()));
  const known = new Map<number, Slot[]>();

  return (day) => {
    const key = day.getTime();
    const slots =
      known.get(key) ??
      (closed.has(key) ? [] : slotsOfDay(rows, day, durationMin, policy));
    known.set(key, slots);
    return slots;
  };
}

function slotsOfDay(
  rows: TeacherRows,
  day: Date,
  durationMin: number,
  policy: SchedulingPolicy,
): Slot[] {
  const at = day.getTime();
  const weekday = calendarWeekday(day);

  const rules = rows.availabilityRules.filter(
    (rule) =>
      rule.weekday === weekday &&
      rule.effectiveFrom.getTime() <= at &&
      (rule.effectiveTo === null || rule.effectiveTo.getTime() >= at),
  );
  const overrides = rows.availabilityOverrides.filter(
    (row) => row.date.getTime() === at,
  );
  const extraBands = overrides
    .filter((row) => !row.isBlocked && row.startMinute !== null)
    .map((row) => ({
      startMinute: row.startMinute as number,
      endMinute: row.endMinute as number,
    }));
  const sessions = rows.bookingSessions.filter(
    (row) => row.sessionDate.getTime() === at,
  );

  return computeSlots(
    {
      date: day,
      now: new Date(),
      serviceDurationMin: durationMin,
      // No rule for this day means closed — see `openBandsFor`.
      availability: openBandsFor(rules, extraBands, policy),
      extraBands,
      // A block with no times blocks the entire day.
      blockedBands: overrides
        .filter((row) => row.isBlocked)
        .map((row) => ({
          startMinute: row.startMinute ?? 0,
          endMinute: row.endMinute ?? 24 * 60,
        })),
      busy: sessions.map((row) => ({
        startMinute: row.fromMinute,
        endMinute: row.toMinute,
      })),
      sessionGapMin: sessionGapOf(rows.sessionGapMin, policy),
      sessionsToday: sessions.length,
      dailySessionCap: rows.dailySessionCap,
      isBlockedDay: rows.leaves.some(
        (leave) => leave.fromDate.getTime() <= at && leave.toDate.getTime() >= at,
      ),
    },
    policy,
  );
}

/**
 * The starts on the first day that this teacher can also keep on every later
 * day (client, 15-12-2026): a package is bookable only when **all** of its
 * sessions are inside the availability the trainer published.
 */
export function startsForAllDays(teacher: TeacherDays, days: Date[]): Slot[] {
  const [first, ...later] = days;
  if (!first) return [];

  return teacher(first).filter((slot) =>
    later.every((day) =>
      teacher(day).some((other) => other.fromMinute === slot.fromMinute),
    ),
  );
}

/** Many teachers' slots as one grid, with how many can take each. */
export function toSlotOptions(perTeacher: Slot[][]): SlotOption[] {
  const tally = new Map<number, SlotOption>();

  for (const slot of perTeacher.flat()) {
    const seen = tally.get(slot.fromMinute);
    if (seen) {
      seen.availableInstructors += 1;
      continue;
    }
    tally.set(slot.fromMinute, {
      ...slot,
      fromTime: formatMinute(slot.fromMinute),
      toTime: formatMinute(slot.toMinute),
      availableInstructors: 1,
    });
  }

  return [...tally.values()].sort((a, b) => a.fromMinute - b.fromMinute);
}
