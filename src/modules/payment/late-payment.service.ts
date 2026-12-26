import { Injectable, Logger } from '@nestjs/common';
import type { Prisma } from '../../generated/prisma/client';
import { BookingNotifications } from '../booking/booking.notifications';
import { BookingService } from '../booking/booking.service';
import {
  ITS_LATE_REFUND,
  PAID_AFTER_CANCEL,
  PAID_AFTER_HOLD,
} from '../booking/late-payment';
import { PAID_STATUSES, wasPaid } from '../booking/paid-status';
import { isCancelledWhole } from '../booking/session-counts';
import { lateReasonText } from './payment-claim';
import { lockBooking } from './refund-limit';
import { RefundTriesService } from './refund-tries.service';
import { SourceRefundService } from './source-refund.service';

export interface LateRefund {
  id: string;
  amount: number;
  reason: string;
}

/**
 * Money captured for a booking that no longer holds anything: the 15 minutes
 * were over, or somebody had cancelled it (client, 26-12-2026).
 *
 * The booking is held again when its hold only ran out and the trainer is
 * still free. Otherwise the whole amount goes back to where it came from.
 */
@Injectable()
export class LatePaymentService {
  private readonly logger = new Logger(LatePaymentService.name);

  constructor(
    private readonly booking: BookingService,
    private readonly source: SourceRefundService,
    private readonly tries: RefundTriesService,
    private readonly notifier: BookingNotifications,
  ) {}

  /**
   * Called by the one settlement that claimed the capture, in its transaction.
   * Null: there is a booking to confirm, go on. Otherwise the refund it
   * recorded, for `sendBack` once the transaction has committed.
   *
   * The booking is `FAILED` until the gateway has given the money back, then
   * `REFUNDED` (`refund-status.ts`). It is never `PAID`, and has no invoice.
   */
  async refuseIfGone(
    tx: Prisma.TransactionClient,
    bookingId: string,
    gatewayPaymentId: string,
  ): Promise<LateRefund | null> {
    // First: a cancel, or the job that ends the hold, may be at work on it.
    await lockBooking(tx, bookingId);
    const booking = await tx.booking.findUniqueOrThrow({
      where: { id: bookingId },
      select: {
        paymentStatus: true,
        payable: true,
        deletedAt: true,
        sessions: { select: { status: true } },
        refunds: ITS_LATE_REFUND,
      },
    });

    // A second late payment goes the way of the first: never confirmed after.
    let reason = booking.refunds[0]?.slabApplied;

    if (!reason) {
      // Paid already: a second payment, which the settlement answers itself.
      if (wasPaid(booking.paymentStatus)) return null;
      if (!booking.deletedAt && !isCancelledWhole(booking.sessions)) return null;

      const outcome = await this.booking.reviveReleased(tx, bookingId);
      if (outcome === 'REVIVED') return null;
      reason = outcome === 'TAKEN' ? PAID_AFTER_HOLD : PAID_AFTER_CANCEL;
    }

    const refund = await tx.refund.create({
      data: {
        bookingId,
        slabApplied: reason,
        amount: booking.payable,
        mode: 'SOURCE',
        status: 'PENDING',
      },
      select: { id: true },
    });
    await this.tries.open(tx, refund.id, bookingId, gatewayPaymentId);
    await tx.booking.updateMany({
      where: { id: bookingId, paymentStatus: { notIn: PAID_STATUSES } },
      data: { paymentStatus: 'FAILED', holdExpiresAt: null },
    });

    return { id: refund.id, amount: Number(booking.payable), reason };
  }

  /** The refund itself, and the news to the customer. After the commit. */
  async sendBack(
    booking: { id: string; code: string },
    refund: LateRefund,
  ): Promise<void> {
    this.logger.warn(
      `${booking.code} was paid too late (${refund.reason}): sending ${refund.amount} back`,
    );
    await this.source.send(refund.id);
    await this.notifier.paymentFailed(
      booking.id,
      lateReasonText(refund.reason, refund.amount),
    );
  }
}
