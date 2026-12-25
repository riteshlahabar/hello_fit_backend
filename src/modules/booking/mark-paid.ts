import type { Prisma } from '../../generated/prisma/client';
import type { PaymentStatus } from '../../generated/prisma/enums';
import { PAID_STATUSES } from './paid-status';

export interface PaidSession {
  id: string;
  instructorId: string | null;
}

/**
 * Marks a booking paid **once** and confirms its held sessions, inside the
 * caller's transaction.
 *
 * The status is part of the update's own condition, so of two payments that
 * arrive together the second waits for the first, matches nothing and gets
 * `null`. The caller must then throw, which rolls its own money back. A
 * booking refunded since is still a paid one.
 */
export async function markBookingPaid(
  tx: Prisma.TransactionClient,
  bookingId: string,
  by: { actorId: string; actorType: 'ADMIN' | 'SYSTEM' },
  alsoRefuse: PaymentStatus[] = [],
): Promise<PaidSession[] | null> {
  const claimed = await tx.booking.updateMany({
    where: {
      id: bookingId,
      deletedAt: null,
      paymentStatus: { notIn: [...PAID_STATUSES, ...alsoRefuse] },
    },
    data: { paymentStatus: 'PAID', holdExpiresAt: null },
  });

  if (claimed.count === 0) return null;

  const sessions = await tx.bookingSession.updateManyAndReturn({
    where: { bookingId, status: 'PENDING_PAYMENT' },
    data: { status: 'CONFIRMED' },
    select: { id: true, instructorId: true, sequence: true },
  });

  await tx.bookingStatusHistory.createMany({
    data: sessions.map((session) => ({
      bookingId,
      sessionId: session.id,
      fromStatus: 'PENDING_PAYMENT' as const,
      toStatus: 'CONFIRMED' as const,
      actorType: by.actorType,
      actorId: by.actorType === 'ADMIN' ? by.actorId : null,
      reason: 'Payment confirmed',
    })),
  });

  return sessions.sort((a, b) => a.sequence - b.sequence);
}
