import { toPaise, toRupees } from '../booking/paid-share';
import type { Prisma } from '../../generated/prisma/client';
import type { RefundState } from '../../generated/prisma/enums';

type Tx = Prisma.TransactionClient;

/** Refunds that gave nothing back and never will. */
export const DEAD_REFUNDS: RefundState[] = ['FAILED', 'REJECTED'];

export interface EarlierRefund {
  sessionId: string | null;
  amount: unknown;
}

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
 * What may still be refunded for a session, up to `wanted`.
 *
 * Two limits, whatever the slab says: a session is refunded once, even if it
 * was put back to work after its first cancellation, and a booking never
 * gives back more than was paid for it.
 */
export function refundable(
  earlier: EarlierRefund[],
  sessionId: string,
  payable: unknown,
  wanted: number,
): number {
  if (earlier.some((refund) => refund.sessionId === sessionId)) return 0;

  const refunded = earlier.reduce(
    (sum, row) => sum + toPaise(Number(row.amount)),
    0,
  );
  const left = toPaise(Number(payable)) - refunded;
  return toRupees(Math.max(0, Math.min(toPaise(wanted), left)));
}

/** The refunds of a booking that count against what may still be given back. */
export function earlierRefunds(
  db: Pick<Tx, 'refund'>,
  bookingId: string,
): Promise<EarlierRefund[]> {
  return db.refund.findMany({
    where: { bookingId, status: { notIn: DEAD_REFUNDS } },
    select: { sessionId: true, amount: true },
  });
}

/** `refundable` from the database. Call it with the booking locked. */
export async function refundableNow(
  tx: Tx,
  sessionId: string,
  booking: { id: string; payable: unknown },
  wanted: number,
): Promise<number> {
  const earlier = await earlierRefunds(tx, booking.id);
  return refundable(earlier, sessionId, booking.payable, wanted);
}
