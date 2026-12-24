import type { Prisma } from '../../generated/prisma/client';

type Tx = Prisma.TransactionClient;

/**
 * Holds the booking row until the transaction ends, so refunds on two of its
 * sessions are worked out one after the other.
 *
 * `NO KEY UPDATE`, not `UPDATE`: every history row points at the booking, and
 * the stronger lock would deadlock with a session being completed meanwhile.
 */
export async function lockBooking(tx: Tx, bookingId: string): Promise<void> {
  await tx.$queryRaw`SELECT id FROM bookings WHERE id = ${bookingId}::uuid FOR NO KEY UPDATE`;
}

/**
 * What may still be refunded for a session, up to `wanted`. Call it with the
 * booking locked.
 *
 * Two limits, whatever the slab says: a session is refunded once, even if it
 * was put back to work after its first cancellation, and a booking never
 * gives back more than was paid for it.
 */
export async function refundableNow(
  tx: Tx,
  sessionId: string,
  booking: { id: string; payable: unknown },
  wanted: number,
): Promise<number> {
  const earlier = await tx.refund.findMany({
    where: { bookingId: booking.id, status: { notIn: ['FAILED', 'REJECTED'] } },
    select: { sessionId: true, amount: true },
  });

  if (earlier.some((refund) => refund.sessionId === sessionId)) return 0;

  const refunded = earlier.reduce((sum, row) => sum + Number(row.amount), 0);
  const left = Math.round((Number(booking.payable) - refunded) * 100) / 100;
  return Math.max(0, Math.min(wanted, left));
}
