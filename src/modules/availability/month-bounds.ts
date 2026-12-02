import { BadRequestException } from '@nestjs/common';
import { ErrorCode } from '../../common/errors/error-codes';
import { todayCalendar } from '../../common/dates/calendar';

const MONTH = /^(0[1-9]|1[0-2])-(\d{4})$/;

export interface MonthBounds {
  monthStart: Date;
  monthEnd: Date;
  /** Echoed back as `mm-yyyy`, so the screen can label what it asked for. */
  label: string;
}

/**
 * `mm-yyyy` to the first and last calendar day of that month.
 *
 * `mm-yyyy` and not `yyyy-mm` because hard rule 4 puts the day part first
 * everywhere a person reads a date, and a month is that format minus the day.
 * Omitted means the current month, so page 67 can open with no parameter.
 *
 * Both bounds are UTC midnight, matching how every `date` column in this
 * schema round-trips — `common/dates/calendar.ts` explains why.
 */
export function monthBounds(month: string | undefined): MonthBounds {
  if (!month) {
    const today = todayCalendar();
    return boundsOf(today.getUTCFullYear(), today.getUTCMonth());
  }

  const match = MONTH.exec(month.trim());

  if (!match) {
    throw new BadRequestException({
      code: ErrorCode.VALIDATION_FAILED,
      message: 'month must be mm-yyyy',
    });
  }

  return boundsOf(Number(match[2]), Number(match[1]) - 1);
}

function boundsOf(year: number, monthIndex: number): MonthBounds {
  return {
    monthStart: new Date(Date.UTC(year, monthIndex, 1)),
    // Day 0 of the next month is the last day of this one.
    monthEnd: new Date(Date.UTC(year, monthIndex + 1, 0)),
    label: `${String(monthIndex + 1).padStart(2, '0')}-${year}`,
  };
}
