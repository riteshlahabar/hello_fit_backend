import type { SchedulingPolicy } from '../settings/settings.defaults';
import {
  minutesOfLocalDay,
  todayCalendar,
} from '../../common/dates/calendar';
import { mergeBands, subtractBands, type TimeBand } from './time-band';

export {
  clashesWithBuffer,
  formatMinute,
  mergeBands,
  subtractBands,
  type TimeBand,
} from './time-band';

/**
 * Slot computation (spec 3.1 step 4). Pure arithmetic on minutes-from-midnight
 * so no time-zone conversion can shift a session by an hour.
 *
 * A slot survives only if it clears every one of: the teacher weekly rule, any
 * date override, institute working hours, holidays, the lead time, the daily
 * session cap, and every existing assignment widened by the trainer's own
 * break on both sides.
 */

export interface BusyBand extends TimeBand {
  /** Buffer already applied to this band, if any. */
  bufferMin?: number;
}

export interface SlotInput {
  /** Date being searched, used only for the lead-time comparison. */
  date: Date;
  now: Date;
  serviceDurationMin: number;
  /** Weekly availability bands that apply to this date. */
  availability: TimeBand[];
  /** Extra bands opened for this specific date. */
  extraBands?: TimeBand[];
  /** Bands blocked for this specific date. */
  blockedBands?: TimeBand[];
  /** Existing sessions for this teacher on this date. */
  busy: BusyBand[];
  /** This trainer's break between sessions — `session-gap.ts`. */
  sessionGapMin: number;
  /** Sessions already booked on this date, against the cap. */
  sessionsToday: number;
  dailySessionCap: number;
  /** True when a holiday or approved leave covers the whole date. */
  isBlockedDay?: boolean;
}

export interface Slot {
  fromMinute: number;
  toMinute: number;
}

export function computeSlots(
  input: SlotInput,
  policy: SchedulingPolicy,
): Slot[] {
  if (input.isBlockedDay) return [];
  if (input.sessionsToday >= input.dailySessionCap) return [];
  if (input.serviceDurationMin <= 0) return [];

  // Teacher availability, widened by any date-specific extra bands and
  // clipped to institute working hours.
  const opened = [...input.availability, ...(input.extraBands ?? [])]
    .map((band) => ({
      startMinute: Math.max(band.startMinute, policy.instituteOpenMinute),
      endMinute: Math.min(band.endMinute, policy.instituteCloseMinute),
    }))
    .filter((band) => band.endMinute > band.startMinute);

  // Existing sessions block their own time plus the trainer's break either
  // side, so the next one starts only once the break is over.
  const busyWithBuffer: TimeBand[] = input.busy.map((band) => {
    const buffer = band.bufferMin ?? input.sessionGapMin;
    return {
      startMinute: band.startMinute - buffer,
      endMinute: band.endMinute + buffer,
    };
  });

  const free = subtractBands(mergeBands(opened), [
    ...busyWithBuffer,
    ...(input.blockedBands ?? []),
  ]);

  // Earliest start allowed by the lead time, expressed in minutes from
  // midnight on the searched date.
  const leadCutoff = startMinuteCutoff(input.date, input.now, policy);

  const length = input.serviceDurationMin;

  return ownStarts(opened, length, input.sessionGapMin)
    .filter(
      (start) =>
        start >= leadCutoff &&
        free.some(
          (band) =>
            start >= band.startMinute && start + length <= band.endMinute,
        ),
    )
    .map((start) => ({ fromMinute: start, toMinute: start + length }));
}

/**
 * The start times the trainer's own slots give (client, 15-12-2026): 12-1 and
 * 1-2 offer 12:00 and 13:00, never 12:30. A slot longer than the session is
 * split by the session's length plus the trainer's break: 12-3 with a break of
 * 15 offers 12:00 and 13:15. One shorter than it offers its own start only,
 * which survives when the slot touching it is free too.
 */
function ownStarts(bands: TimeBand[], length: number, gap: number): number[] {
  const starts = new Set<number>();
  const step = length + gap;

  for (const band of bands) {
    starts.add(band.startMinute);
    for (
      let start = band.startMinute + step;
      start + length <= band.endMinute;
      start += step
    ) {
      starts.add(start);
    }
  }

  return [...starts].sort((a, b) => a - b);
}

/**
 * Minutes-from-midnight before which a slot is too soon to book. Returns a
 * negative number for future dates (no restriction) and a very large number
 * for past dates (nothing bookable).
 */
function startMinuteCutoff(
  date: Date,
  now: Date,
  policy: SchedulingPolicy,
): number {
  // Compared as calendar days: the searched date arrives as UTC midnight
  // from a date column, while "now" is an instant. Both are read in IST —
  // the server's own zone was used until 02-12-2026, which on a UTC VPS
  // would have gone on offering today's past slots until 05:30 every day.
  const dayStart = Date.UTC(
    date.getUTCFullYear(),
    date.getUTCMonth(),
    date.getUTCDate(),
  );
  const nowDayStart = todayCalendar(now).getTime();

  if (dayStart > nowDayStart) return Number.NEGATIVE_INFINITY;
  if (dayStart < nowDayStart) return Number.POSITIVE_INFINITY;

  return minutesOfLocalDay(now) + policy.minLeadTimeMinutes;
}
