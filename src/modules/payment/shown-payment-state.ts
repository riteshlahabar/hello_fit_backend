import type { Prisma } from '../../generated/prisma/client';
import type { PaymentState, PaymentStatus } from '../../generated/prisma/enums';
import type { PrismaService } from '../../prisma/prisma.service';

/**
 * A transaction's state as the admin sees it: the gateway's own state, with
 * `CAPTURED` split by what became of the money.
 *
 * `Payment.status` stays `CAPTURED` after a refund, because the capture did
 * happen and a refund to source, a retried verify and the webhook all look for
 * it. Whether the money went back is on the booking (`refund-status.ts`).
 */
export const SHOWN_PAYMENT_STATES = [
  'CREATED',
  'AUTHORIZED',
  'CAPTURED',
  'PARTIALLY_REFUNDED',
  'REFUNDED',
  'FAILED',
] as const;

export type ShownPaymentState = (typeof SHOWN_PAYMENT_STATES)[number];

const isRefundStatus = (
  status: PaymentStatus,
): status is 'PARTIALLY_REFUNDED' | 'REFUNDED' =>
  status === 'PARTIALLY_REFUNDED' || status === 'REFUNDED';

export function shownStateOf(
  state: PaymentState,
  bookingStatus: PaymentStatus,
): ShownPaymentState {
  return state === 'CAPTURED' && isRefundStatus(bookingStatus)
    ? bookingStatus
    : state;
}

/** `shownStateOf` as a query. Every payment matches exactly one state. */
export function shownStateWhere(
  state: ShownPaymentState,
): Prisma.PaymentWhereInput {
  switch (state) {
    case 'CAPTURED':
      return {
        status: 'CAPTURED',
        booking: {
          paymentStatus: { notIn: ['PARTIALLY_REFUNDED', 'REFUNDED'] },
        },
      };
    case 'PARTIALLY_REFUNDED':
      return { status: 'CAPTURED', booking: { paymentStatus: state } };
    case 'REFUNDED':
      return {
        OR: [
          { status: 'REFUNDED' },
          { status: 'CAPTURED', booking: { paymentStatus: state } },
        ],
      };
    default:
      return { status: state };
  }
}

/** Count and total per shown state, for the states that have any. */
export async function paymentsByShownState(
  prisma: PrismaService,
  where: Prisma.PaymentWhereInput,
) {
  const rows = await Promise.all(
    SHOWN_PAYMENT_STATES.map(async (status) => ({
      status,
      ...(await prisma.payment.aggregate({
        where: { AND: [where, shownStateWhere(status)] },
        _count: { _all: true },
        _sum: { amount: true },
      })),
    })),
  );
  return rows.filter((row) => row._count._all > 0);
}
