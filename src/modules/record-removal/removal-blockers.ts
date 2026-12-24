import type { Prisma } from '../../generated/prisma/client';
import type { RefundState, SessionStatus } from '../../generated/prisma/enums';
import { owedToCustomer } from './owed-to-customer';

/** Sessions that have not run their course, so somebody still expects them. */
const LIVE_SESSIONS: SessionStatus[] = [
  'PENDING_PAYMENT',
  'CONFIRMED',
  'ASSIGNED',
  'EN_ROUTE',
  'IN_PROGRESS',
  'REASSIGNMENT_NEEDED',
  'RESCHEDULE_REQUESTED',
];

/** FAILED counts: the money is still owed, the transfer just did not land. */
const OPEN_REFUNDS: RefundState[] = [
  'PENDING',
  'APPROVED',
  'PROCESSING',
  'FAILED',
];

/** Bookings of any status: the client wants them deleted first (16-12-2026). */
export function customerBookings(tx: Prisma.TransactionClient, id: string) {
  return tx.booking.count({ where: { customerId: id, deletedAt: null } });
}

/** Bookings this trainer is on, or has been asked to take and not answered. */
export function instructorBookings(tx: Prisma.TransactionClient, id: string) {
  return tx.booking.count({
    where: {
      deletedAt: null,
      sessions: {
        some: {
          deletedAt: null,
          OR: [
            { instructorId: id },
            {
              status: { in: LIVE_SESSIONS },
              assignments: { some: { instructorId: id, response: 'PENDING' } },
            },
          ],
        },
      },
    },
  });
}

/** Money still owed to a customer once their bookings are gone. */
export async function customerBlockers(
  tx: Prisma.TransactionClient,
  customerId: string,
): Promise<string[]> {
  const refunds = await tx.refund.count({
    where: { booking: { customerId }, status: { in: OPEN_REFUNDS } },
  });
  const wallet = await tx.walletAccount.count({
    where: { customerId, balance: { gt: 0 } },
  });

  return [
    ...(refunds > 0 ? [`${refunds} pending refund(s)`] : []),
    ...(wallet > 0 ? ['a wallet balance'] : []),
  ];
}

/** Money still owed to a trainer once their bookings are gone. */
export async function instructorBlockers(
  tx: Prisma.TransactionClient,
  instructorId: string,
): Promise<string[]> {
  const earnings = await tx.earning.count({
    where: { instructorId, status: { not: 'PAID' } },
  });
  // A FAILED payout is left out: its earnings are still unpaid and counted.
  const payouts = await tx.payout.count({
    where: { instructorId, status: { notIn: ['PAID', 'FAILED'] } },
  });

  return [
    ...(earnings > 0 ? [`${earnings} unpaid earning(s)`] : []),
    ...(payouts > 0 ? [`${payouts} open payout(s)`] : []),
  ];
}

/** Sessions of this booking that have not finished or been cancelled. */
export function openSessions(tx: Prisma.TransactionClient, bookingId: string) {
  return tx.bookingSession.count({
    where: { bookingId, deletedAt: null, status: { in: LIVE_SESSIONS } },
  });
}

/** Money still in motion on a booking. */
export async function bookingBlockers(
  tx: Prisma.TransactionClient,
  bookingId: string,
): Promise<string[]> {
  const refunds = await tx.refund.count({
    where: { bookingId, status: { in: OPEN_REFUNDS } },
  });
  const earnings = await tx.earning.count({
    where: { session: { bookingId }, status: { not: 'PAID' } },
  });
  const owed = await owedToCustomer(tx, bookingId);

  return [
    ...(owed > 0 ? [`₹${owed.toFixed(2)} to give back to the customer`] : []),
    ...(refunds > 0 ? [`${refunds} pending refund(s)`] : []),
    ...(earnings > 0 ? [`${earnings} unpaid trainer earning(s)`] : []),
  ];
}
