import type { Prisma } from '../../generated/prisma/client';
import { fullyCompletedWhere } from '../booking/session-counts';
import { BOOKING_BUCKETS, type BookingBucket } from './trainer-view';

/** What `bookingOverviews` reads of each session. */
export const OVERVIEW = {
  bookingId: true,
  status: true,
  sessionDate: true,
  fromMinute: true,
  toMinute: true,
  durationMin: true,
} satisfies Prisma.BookingSessionSelect;

export interface BookingListFilter {
  status?: BookingBucket | 'all';
  q?: string;
}

/** `mine` — the trainer's visible sessions — cut down to one tab and search. */
export function listedWhere(
  mine: Prisma.BookingSessionWhereInput & { instructorId: string },
  filter: BookingListFilter,
): Prisma.BookingSessionWhereInput {
  const bucket =
    filter.status && filter.status !== 'all' ? filter.status : null;

  return {
    ...mine,
    ...(bucket && { status: { in: [...BOOKING_BUCKETS[bucket]] } }),
    // Completed is said of the booking, not of one session: a package with
    // sessions left stays off this tab (client, 24-12-2026).
    ...(bucket === 'completed' && {
      booking: fullyCompletedWhere({
        instructorId: mine.instructorId,
        deletedAt: null,
      }),
    }),
    ...(filter.q ? { OR: searchOn(filter.q) } : {}),
  };
}

/** Code, client name or service name — the one search box pages 30 and 37 share. */
function searchOn(q: string): Prisma.BookingSessionWhereInput[] {
  return [
    { booking: { code: { contains: q, mode: 'insensitive' } } },
    { booking: { customer: { name: { contains: q, mode: 'insensitive' } } } },
    { service: { name: { contains: q, mode: 'insensitive' } } },
  ];
}
