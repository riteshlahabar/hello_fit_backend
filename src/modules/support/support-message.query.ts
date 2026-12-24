import { BadRequestException } from '@nestjs/common';
import { addCalendarDays, sessionStartsAt } from '../../common/dates/calendar';
import { parseDdMmYyyy } from '../../common/dates/format';
import { ErrorCode } from '../../common/errors/error-codes';
import type { Prisma } from '../../generated/prisma/client';
import type { SupportFiltersDto } from './dto/admin-support.dto';
import { parseMessageNumber } from './support.rules';

/** The admin table's filters. The export uses the same ones. */
export function supportMessageWhere(
  filters: SupportFiltersDto,
): Prisma.SupportMessageWhereInput {
  const createdAt = dayRange(filters.from, filters.to);
  const q = filters.q?.trim();
  return {
    ...(filters.status && { status: filters.status }),
    ...(filters.topic && { topic: filters.topic }),
    ...(createdAt && { createdAt }),
    ...(q && { OR: searchFor(q) }),
  };
}

/** Midnight to midnight in India, whatever zone the server runs in. */
function dayRange(
  from?: string,
  to?: string,
): Prisma.DateTimeFilter | undefined {
  const first = from ? parseDdMmYyyy(from) : null;
  const last = to ? parseDdMmYyyy(to) : null;
  if (!first && !last) return undefined;
  if (first && last && first > last) {
    throw new BadRequestException({
      code: ErrorCode.VALIDATION_FAILED,
      message: 'The From date must not be after the To date',
      details: [{ field: 'from', message: 'Must not be after the To date' }],
    });
  }
  return {
    ...(first && { gte: sessionStartsAt(first, 0) }),
    ...(last && { lt: sessionStartsAt(addCalendarDays(last, 1), 0) }),
  };
}

function searchFor(q: string): Prisma.SupportMessageWhereInput[] {
  const contains = { contains: q, mode: 'insensitive' as const };
  const number = parseMessageNumber(q);
  return [
    { name: contains },
    { mobile: contains },
    { email: contains },
    { message: contains },
    { bookingRef: contains },
    { booking: { code: contains } },
    ...(number === null ? [] : [{ number }]),
  ];
}
