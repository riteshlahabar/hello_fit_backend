import type { Prisma } from '../../generated/prisma/client';

/** A completed session whose review window has closed. */
export interface ClosedSession {
  id: string;
  bookingId: string;
  instructorId: string | null;
  booking: { customerId: string };
  reviews: Array<{ authorType: 'CUSTOMER' | 'INSTRUCTOR' }>;
}

/** One EXPIRED row for each side that never wrote. */
export function unwrittenReviews(
  session: ClosedSession,
): Prisma.ReviewCreateManyInput[] {
  const { instructorId, booking } = session;
  if (!instructorId) return [];

  const written = new Set(session.reviews.map((r) => r.authorType));
  const base = {
    sessionId: session.id,
    bookingId: session.bookingId,
    // Nothing was rated; the row exists only to record the silence.
    overallRating: 0,
    state: 'EXPIRED' as const,
  };

  const rows: Prisma.ReviewCreateManyInput[] = [
    {
      ...base,
      authorType: 'CUSTOMER',
      authorId: booking.customerId,
      subjectType: 'INSTRUCTOR',
      subjectId: instructorId,
      direction: 'CUSTOMER_TO_INSTRUCTOR',
    },
    {
      ...base,
      authorType: 'INSTRUCTOR',
      authorId: instructorId,
      subjectType: 'CUSTOMER',
      subjectId: booking.customerId,
      direction: 'INSTRUCTOR_TO_CUSTOMER',
    },
  ];

  return rows.filter((row) => !written.has(row.authorType));
}
