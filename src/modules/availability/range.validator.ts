import type { SchedulingPolicy } from '../settings/settings.defaults';
import { formatClock } from '../../common/dates/clock';
import { calendarDaysBetween } from '../../common/dates/calendar';
import { formatDate } from '../../common/dates/format';

export interface RangeInput {
  fromDate: Date;
  toDate: Date;
  weekdays: number[];
  slots: { startMinute: number; endMinute: number }[];
}

/**
 * A typo'd year — `07-12-2206` — would otherwise save a range that never
 * expires and that nothing sweeps up. Two years is past any real schedule.
 */
const MAX_RANGE_DAYS = 730;

/**
 * Everything wrong with one page-67 save, as messages the screen can show
 * against its own fields. Pure: no Prisma, no clock beyond the `today` passed
 * in, so the rules are unit-testable without a database.
 *
 * **Overlap across *different* saved ranges is legal** (client, 02-12-2026) —
 * ranges add up, and a day covered twice is bookable in both windows. Only
 * overlap *inside one save* is a mistake, because two rows for the same
 * weekday and the same minutes are a duplicate, not a wider window.
 */
export function rangeErrors(
  input: RangeInput,
  policy: SchedulingPolicy,
  today: Date,
): string[] {
  return [
    ...dateErrors(input, today),
    ...slotErrors(input.slots, policy),
    ...overlapErrors(input.slots),
  ];
}

function dateErrors(input: RangeInput, today: Date): string[] {
  const errors: string[] = [];
  const span = calendarDaysBetween(input.fromDate, input.toDate);

  if (span < 0) {
    errors.push('To date cannot be before From date');
  } else if (span > MAX_RANGE_DAYS) {
    errors.push(`A range cannot be longer than ${MAX_RANGE_DAYS} days`);
  }

  // Equal is fine: From = To is the "any single date" case.
  if (calendarDaysBetween(today, input.fromDate) < 0) {
    errors.push(`From date cannot be in the past (today is ${formatDate(today)})`);
  }

  return errors;
}

function slotErrors(
  slots: RangeInput['slots'],
  policy: SchedulingPolicy,
): string[] {
  const errors: string[] = [];
  const { slotGranularityMin, instituteOpenMinute, instituteCloseMinute } =
    policy;

  for (const [index, slot] of slots.entries()) {
    const label = `Slot ${index + 1}`;

    if (slot.endMinute <= slot.startMinute) {
      errors.push(`${label}: the end time must be after the start time`);
      // The remaining checks would pile three messages onto one bad row.
      continue;
    }

    if (
      slot.startMinute % slotGranularityMin !== 0 ||
      slot.endMinute % slotGranularityMin !== 0
    ) {
      errors.push(
        `${label}: times must fall on ${slotGranularityMin}-minute steps`,
      );
    }

    if (
      slot.startMinute < instituteOpenMinute ||
      slot.endMinute > instituteCloseMinute
    ) {
      errors.push(
        `${label}: must sit between ${formatClock(instituteOpenMinute)} and ` +
          `${formatClock(instituteCloseMinute)}`,
      );
    }
  }

  return errors;
}

/** Two slots in one save that cover the same minutes. */
function overlapErrors(slots: RangeInput['slots']): string[] {
  const errors: string[] = [];
  const sorted = [...slots]
    .map((slot, index) => ({ ...slot, index }))
    .sort((a, b) => a.startMinute - b.startMinute);

  for (let i = 1; i < sorted.length; i += 1) {
    const previous = sorted[i - 1];
    const current = sorted[i];

    if (current.startMinute < previous.endMinute) {
      errors.push(
        `Slot ${previous.index + 1} and slot ${current.index + 1} overlap ` +
          `(${formatClock(previous.startMinute)}-${formatClock(previous.endMinute)} ` +
          `and ${formatClock(current.startMinute)}-${formatClock(current.endMinute)})`,
      );
    }
  }

  return errors;
}
