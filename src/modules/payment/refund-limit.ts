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

/**
 * Money that is back with the customer, on its way, or **may** be: a failed
 * refund whose last request got no answer still counts.
 */
const COUNTS = {
  OR: [
    { status: { notIn: DEAD_REFUNDS } },
    { status: 'FAILED', send: { openKey: { not: null } } },
  ],
} satisfies Prisma.RefundWhereInput;

/** The refunds of a booking that count against what may still be given back. */
export function earlierRefunds(
  db: Pick<Tx, 'refund'>,
  bookingId: string,
  exceptId?: string,
): Promise<EarlierRefund[]> {
  return db.refund.findMany({
    where: { bookingId, ...COUNTS, ...(exceptId && { id: { not: exceptId } }) },
    select: { sessionId: true, amount: true },
  });
}

/**
 * Whether a refund recorded earlier may still be sent. While it stood failed,
 * its session may have been refunded another way. Call it with the booking
 * locked.
 */
export async function isStillOwed(
  tx: Tx,
  refund: {
    id: string;
    bookingId: string;
    sessionId: string | null;
    amount: unknown;
    payable: unknown;
    gatewayPaymentId: string;
  },
): Promise<boolean> {
  const wanted = toPaise(Number(refund.amount));

  // A late payment's refund is of no session, and each is of its own payment.
  if (refund.sessionId) {
    const earlier = await earlierRefunds(tx, refund.bookingId, refund.id);
    const left = refundable(
      earlier,
      refund.sessionId,
      refund.payable,
      Number(refund.amount),
    );
    if (toPaise(left) < wanted) return false;
  }

  const { gatewayPaymentId } = refund;
  const payment = await tx.payment.findUnique({
    where: { gatewayPaymentId },
    select: { amount: true },
  });
  const { _sum } = await tx.refund.aggregate({
    where: { id: { not: refund.id }, AND: [COUNTS, { send: { gatewayPaymentId } }] },
    _sum: { amount: true },
  });
  const given = toPaise(Number(_sum.amount ?? 0));
  return given + wanted <= toPaise(Number(payment?.amount ?? 0));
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
