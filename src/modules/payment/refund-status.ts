import { PAID_STATUSES } from '../booking/paid-status';
import { toPaise } from '../booking/paid-share';
import type { Prisma } from '../../generated/prisma/client';
import type { PaymentStatus } from '../../generated/prisma/enums';

/** What a paid booking's payment status is once `refunded` has gone back. */
export function statusAfterRefunds(
  payable: number,
  refunded: number,
): Extract<PaymentStatus, 'PAID' | 'PARTIALLY_REFUNDED' | 'REFUNDED'> {
  if (toPaise(refunded) <= 0) return 'PAID';
  return toPaise(refunded) >= toPaise(payable)
    ? 'REFUNDED'
    : 'PARTIALLY_REFUNDED';
}

/**
 * Sets a booking's payment status from the refunds that **went through**: one
 * waiting on the gateway, or failed there, has given nothing back yet.
 *
 * Call it with the booking locked (`refund-limit.ts`), after the refund row
 * reached its state and in the same transaction. The goodwill credit is not a
 * refund and is not counted.
 */
export async function updateRefundStatus(
  tx: Prisma.TransactionClient,
  bookingId: string,
): Promise<PaymentStatus> {
  const booking = await tx.booking.findUniqueOrThrow({
    where: { id: bookingId },
    select: { payable: true, paymentStatus: true },
  });
  if (!PAID_STATUSES.includes(booking.paymentStatus)) {
    return booking.paymentStatus;
  }

  const { _sum } = await tx.refund.aggregate({
    where: { bookingId, status: 'COMPLETED' },
    _sum: { amount: true },
  });
  const paymentStatus = statusAfterRefunds(
    Number(booking.payable),
    Number(_sum.amount ?? 0),
  );

  if (paymentStatus !== booking.paymentStatus) {
    await tx.booking.update({
      where: { id: bookingId },
      data: { paymentStatus },
    });
  }
  return paymentStatus;
}
