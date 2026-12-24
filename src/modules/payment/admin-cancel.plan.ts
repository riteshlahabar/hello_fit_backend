import { isSessionLeft } from '../booking/session-counts';
import { paidForSession } from '../booking/paid-share';
import { wasPaid } from '../booking/paid-status';
import { computeRefund, type RefundResult } from '../booking/refund.calculator';
import { sessionStartsAt } from '../../common/dates/calendar';
import { refundable, type EarlierRefund } from './refund-limit';
import type { RefundSlabs } from '../settings/settings.defaults';
import type { PaymentStatus, SessionStatus } from '../../generated/prisma/enums';

export interface CancellableBooking {
  payable: unknown;
  paymentStatus: PaymentStatus;
  sessions: Array<{
    id: string;
    status: SessionStatus;
    sessionValue: unknown;
    sessionDate: Date;
    fromMinute: number;
    checkIn: { id: string } | null;
  }>;
}

export interface PlannedCancel {
  session: CancellableBooking['sessions'][number];
  outcome: RefundResult;
  /** Rupees this session gives back. */
  amount: number;
}

/**
 * What an admin's Cancel does to a booking: every session not finished,
 * cancelled or missed, each with the refund it raises. The dialog shows it and
 * the cancel carries it out, so the admin is told the amount that is paid.
 */
export function planAdminCancel(
  booking: CancellableBooking,
  earlier: EarlierRefund[],
  slabs: RefundSlabs,
): PlannedCancel[] {
  const paid = wasPaid(booking.paymentStatus);
  const refunds = [...earlier];

  return booking.sessions
    .filter((session) => isSessionLeft(session.status))
    .map((session) => {
      const outcome = computeRefund(
        {
          paidAmount: paidForSession(session.id, booking),
          startsAt: sessionStartsAt(session.sessionDate, session.fromMinute),
          now: new Date(),
          cancelledBy: 'ADMIN',
          hasCheckedIn: Boolean(session.checkIn),
        },
        slabs,
      );
      const amount = paid
        ? refundable(refunds, session.id, booking.payable, outcome.amount)
        : 0;
      if (amount > 0) refunds.push({ sessionId: session.id, amount });

      return { session, outcome, amount };
    });
}
