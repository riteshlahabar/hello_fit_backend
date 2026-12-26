import { paidForSession, toPaise, toRupees } from '../booking/paid-share';
import { LATE_REFUND } from '../booking/late-payment';
import { wasPaid } from '../booking/paid-status';
import { earlierRefunds, refundable } from '../payment/refund-limit';
import type { Prisma } from '../../generated/prisma/client';
import type { SessionStatus } from '../../generated/prisma/enums';

/** Not the customer's doing, so the policy gives all of it back (spec 3.5). */
const REFUNDED_IN_FULL: SessionStatus[] = [
  'CANCELLED_BY_ADMIN',
  'CANCELLED_BY_TEACHER',
  'NO_SHOW_TEACHER',
];

/**
 * Rupees a paid booking still owes its customer: the share of every session
 * the trainer or an admin ended that has no refund at all. A customer's own
 * cancel is left out, because its slab may rightly give nothing.
 */
export async function owedToCustomer(
  tx: Prisma.TransactionClient,
  bookingId: string,
): Promise<number> {
  const booking = await tx.booking.findUniqueOrThrow({
    where: { id: bookingId },
    select: {
      payable: true,
      paymentStatus: true,
      sessions: {
        orderBy: { sequence: 'asc' },
        select: { id: true, status: true, sessionValue: true },
      },
    },
  });
  if (!wasPaid(booking.paymentStatus)) return lateMoneyOwed(tx, bookingId);

  const refunds = await earlierRefunds(tx, bookingId);
  let owed = 0;

  for (const session of booking.sessions) {
    if (!REFUNDED_IN_FULL.includes(session.status)) continue;
    const share = paidForSession(session.id, booking);
    const amount = refundable(refunds, session.id, booking.payable, share);
    refunds.push({ sessionId: session.id, amount });
    owed += toPaise(amount);
  }

  return toRupees(owed);
}

/** Money that came too late for the booking and has not gone back yet. */
async function lateMoneyOwed(
  tx: Prisma.TransactionClient,
  bookingId: string,
): Promise<number> {
  const { _sum } = await tx.refund.aggregate({
    where: { bookingId, ...LATE_REFUND, status: { not: 'COMPLETED' } },
    _sum: { amount: true },
  });
  return Number(_sum.amount ?? 0);
}
