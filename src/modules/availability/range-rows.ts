import {
  addCalendarDays,
  calendarDaysBetween,
} from '../../common/dates/calendar';

/** The columns both the read and the write side need off a rule row. */
export const RULE_SELECT = {
  rangeId: true,
  weekday: true,
  startMinute: true,
  endMinute: true,
  effectiveFrom: true,
  effectiveTo: true,
} as const;

export interface SlotBand {
  startMinute: number;
  endMinute: number;
}

export interface RangeRowsInput {
  instructorId: string;
  rangeId: string;
  weekdays: number[];
  slots: SlotBand[];
  fromDate: Date;
  toDate: Date;
}

/**
 * One page-67 save flattened into rows: `weekdays x slots`, every row carrying
 * the same `rangeId`, `effectiveFrom` and `effectiveTo`.
 *
 * The cross product is the whole storage decision. A range is not its own
 * table because `findSlots` already queries `availability_rules` by weekday on
 * every slot lookup, and a second table would mean a join on the hottest read
 * in the system to answer a question these rows already answer.
 */
export function buildRangeRows(input: RangeRowsInput) {
  return input.weekdays.flatMap((weekday) =>
    input.slots.map((slot) => ({
      instructorId: input.instructorId,
      rangeId: input.rangeId,
      weekday,
      startMinute: slot.startMinute,
      endMinute: slot.endMinute,
      effectiveFrom: input.fromDate,
      effectiveTo: input.toDate,
    })),
  );
}

/**
 * Does any chosen weekday actually occur between the two dates?
 *
 * A range that answers no saves zero rows and reads back as "saved" while
 * changing nothing — "Tuesdays, 07-12-2026 to 07-12-2026" when the 7th is a
 * Monday. Only the first seven days need checking: past a week every weekday
 * has come round.
 */
export function weekdaysOccur(
  fromDate: Date,
  toDate: Date,
  weekdays: number[],
): boolean {
  const span = Math.min(calendarDaysBetween(fromDate, toDate), 6);
  const wanted = new Set(weekdays);

  for (let offset = 0; offset <= span; offset += 1) {
    if (wanted.has(addCalendarDays(fromDate, offset).getUTCDay())) return true;
  }

  return false;
}
