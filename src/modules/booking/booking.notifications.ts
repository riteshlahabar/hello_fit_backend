import { Injectable, Logger } from '@nestjs/common';
import { NotificationService } from '../notification/notification.service';
import { NotificationContextService } from '../notification/notification-context.service';

/** What a failed payment tells the customer of the slot. */
const SLOT_RELEASED = 'Your slot has been released.';
const SLOT_HELD = 'Your slot is still held, so you can try again.';

/**
 * The booking half of PDF §3.9 / US-C14 — "notify the customer of relevant
 * booking events".
 *
 * Kept out of `BookingService` on purpose. That file is already long, and the
 * emit calls want the booking loaded a second time anyway (the code and the
 * first occurrence, formatted for a human); folding that into the create
 * transaction would mean a push decides whether a booking commits.
 *
 * `emit` only writes outbox rows, so a dead FCM cannot fail a payment. The
 * writing can fail too: that is then logged, never thrown, because the booking
 * exists or the money is settled by now. `payment-news.service.ts` tells the
 * customer of a payment later.
 */
@Injectable()
export class BookingNotifications {
  private readonly logger = new Logger(BookingNotifications.name);

  constructor(
    private readonly notifications: NotificationService,
    private readonly context: NotificationContextService,
  ) {}

  /** Slot held, money not taken yet. The customer has minutes to pay. */
  async created(bookingId: string, holdMinutes: number): Promise<void> {
    await this.neverThrow(bookingId, async () => {
      const booking = await this.context.forBooking(bookingId);
      if (!booking) return;

      await this.notifications.emit('booking.created_payment_pending', {
        customer: { customerId: booking.customerId },
        data: {
          bookingCode: booking.bookingCode,
          payable: booking.payable,
          holdMinutes,
        },
      });
    });
  }

  /**
   * Paid and confirmed. `invoiceNo` comes from the caller because only the
   * payment path holds it — the admin "mark paid" route raises no invoice.
   */
  async confirmed(bookingId: string, invoiceNo: string | null): Promise<void> {
    await this.neverThrow(bookingId, async () => {
      const booking = await this.context.forBooking(bookingId);
      if (!booking) return;

      await this.notifications.emit('booking.confirmed', {
        customer: { customerId: booking.customerId },
        admin: true,
        data: {
          bookingCode: booking.bookingCode,
          sessionDate: booking.sessionDate,
          fromTime: booking.fromTime,
          invoiceNo: invoiceNo ?? '',
        },
      });
    });
  }

  /**
   * Gateway refused, the hold ran out, or the money came too late. The slot
   * may still be held after the first, so the message goes by the booking.
   */
  async paymentFailed(bookingId: string, reason: string): Promise<void> {
    await this.neverThrow(bookingId, async () => {
      const booking = await this.context.forBooking(bookingId);
      if (!booking) return;

      await this.notifications.emit('booking.payment_failed', {
        customer: { customerId: booking.customerId },
        admin: true,
        data: {
          bookingCode: booking.bookingCode,
          reason,
          slotStatus: booking.isReleased ? SLOT_RELEASED : SLOT_HELD,
        },
      });
    });
  }

  private async neverThrow(
    bookingId: string,
    tell: () => Promise<void>,
  ): Promise<void> {
    try {
      await tell();
    } catch (error) {
      this.logger.error(
        `The news of booking ${bookingId} could not be written`,
        error instanceof Error ? error.stack : String(error),
      );
    }
  }
}
