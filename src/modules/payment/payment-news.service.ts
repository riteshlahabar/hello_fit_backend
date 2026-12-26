import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { BookingNotifications } from '../booking/booking.notifications';
import { SettingsService } from '../settings/settings.service';
import { lateReasonText } from './payment-claim';
import { minutesAfter } from './refund-retry';
import {
  UntoldPaymentRepository,
  type PaidBetween,
} from './untold-payment.repository';

/**
 * Tells a customer of a payment whose message could not be written when it
 * was settled, or whose server stopped just before. The settlement itself
 * never waits for a message.
 */
@Injectable()
export class PaymentNewsService {
  private readonly logger = new Logger(PaymentNewsService.name);

  /** Per-run cap. What is left is found again by the next one. */
  private static readonly BATCH = 50;

  private running = false;

  constructor(
    private readonly payments: UntoldPaymentRepository,
    private readonly notifier: BookingNotifications,
    private readonly settings: SettingsService,
  ) {}

  @Cron(CronExpression.EVERY_5_MINUTES)
  async run(): Promise<void> {
    if (this.running) return;
    this.running = true;

    try {
      await this.sweep(new Date());
    } catch (error) {
      this.logger.error(
        'Payment news sweep failed',
        error instanceof Error ? error.stack : String(error),
      );
    } finally {
      this.running = false;
    }
  }

  async sweep(now: Date): Promise<void> {
    const { newsAfterMinutes, newsForMinutes } = this.settings.get('payment');
    const paid: PaidBetween = {
      from: minutesAfter(now, -newsForMinutes),
      to: minutesAfter(now, -newsAfterMinutes),
    };

    for (const row of await this.payments.find(paid, PaymentNewsService.BATCH)) {
      await this.payments.tellOnce(row, paid, (payment) =>
        payment.lateReason
          ? this.notifier.paymentFailed(
              payment.bookingId,
              lateReasonText(payment.lateReason, Number(payment.lateAmount)),
            )
          : this.notifier.confirmed(payment.bookingId, payment.invoiceNo),
      );
    }
  }
}
