import { BadRequestException } from '@nestjs/common';
import { ErrorCode } from '../../common/errors/error-codes';
import { parseCalendarDate } from '../../common/dates/calendar';
import {
  packageWeekdays,
  sessionDays,
  type PackageShape,
} from './package-days';
import type { CreateBookingDto } from './dto/booking.dto';

export type Occurrence = { date: Date; fromMinute: number; toMinute: number };

/**
 * Expands a package into dated occurrences on the chosen weekdays, or
 * returns the single requested session.
 */
export function buildOccurrences(
  dto: CreateBookingDto,
  pkg: PackageShape | null,
  durationMin: number,
): Occurrence[] {
  // Always the service's own length. `dto.toMinute` is accepted and ignored:
  // it let a customer hold a trainer all day for the price of one hour.
  const toMinute = dto.fromMinute + durationMin;
  // Parsed as a calendar day so a client in any timezone gets the day it asked for.
  const first = parseCalendarDate(dto.sessionDate);

  // A package restricted to certain weekdays cannot be booked on others.
  if (
    pkg &&
    pkg.allowedWeekdays.length > 0 &&
    packageWeekdays(first, pkg, dto.weekdays).some(
      (day) => !pkg.allowedWeekdays.includes(day),
    )
  ) {
    throw new BadRequestException({
      code: ErrorCode.VALIDATION_FAILED,
      message: 'This package is not available on one of the chosen weekdays',
    });
  }

  return sessionDays(first, pkg, dto.weekdays).map((date) => ({
    date,
    fromMinute: dto.fromMinute,
    toMinute,
  }));
}
