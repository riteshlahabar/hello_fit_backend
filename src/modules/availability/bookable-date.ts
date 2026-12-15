import { BadRequestException } from '@nestjs/common';
import { calendarDaysBetween, todayCalendar } from '../../common/dates/calendar';
import { ErrorCode } from '../../common/errors/error-codes';

/** Not in the past, and not beyond `scheduling.maxAdvanceDays`. */
export function assertBookableDate(date: Date, maxAdvanceDays: number): void {
  const daysAhead = calendarDaysBetween(todayCalendar(), date);

  if (daysAhead < 0) {
    throw new BadRequestException({
      code: ErrorCode.VALIDATION_FAILED,
      message: 'That date has already passed',
    });
  }

  if (daysAhead > maxAdvanceDays) {
    throw new BadRequestException({
      code: ErrorCode.VALIDATION_FAILED,
      message: `Bookings open ${maxAdvanceDays} days in advance`,
    });
  }
}
