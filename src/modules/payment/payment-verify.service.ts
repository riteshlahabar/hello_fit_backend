import {
  BadRequestException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import type { Prisma } from '../../generated/prisma/client';
import { ErrorCode } from '../../common/errors/error-codes';
import { BookingNotifications } from '../booking/booking.notifications';
import {
  PAYMENT_GATEWAY,
  type PaymentGateway,
} from './gateway/payment-gateway';
import { PaymentSettlementService } from './payment-settlement.service';
import { PaymentRepository } from './payment.repository';
import { UnpaidBookingService } from './unpaid-booking.service';

/** Confirming a payment the client reports. */
@Injectable()
export class PaymentVerifyService {
  // Still the context these lines were always logged under.
  private readonly logger = new Logger('PaymentService');

  constructor(
    private readonly repo: PaymentRepository,
    private readonly unpaid: UnpaidBookingService,
    private readonly settlement: PaymentSettlementService,
    private readonly notifier: BookingNotifications,
    @Inject(PAYMENT_GATEWAY) private readonly gateway: PaymentGateway,
  ) {}

  /**
   * Confirms a payment the client reports as complete.
   *
   * Idempotent on `idempotencyKey` (spec 8.1): a retried verify returns the
   * original result instead of charging or confirming twice. The webhook does
   * the same work, so whichever arrives first wins and the other is a no-op.
   */
  async verifyPayment(
    customerId: string,
    input: {
      bookingId: string;
      gatewayOrderId: string;
      gatewayPaymentId: string;
      signature: string;
      idempotencyKey?: string;
    },
  ) {
    if (input.idempotencyKey) {
      const replay = await this.repo.findByIdempotencyKey(input.idempotencyKey);

      if (replay) {
        this.logger.log(
          `Idempotent replay for key ${input.idempotencyKey} → payment ${replay.id}`,
        );
        return { paymentId: replay.id, status: replay.status, replayed: true };
      }
    }

    const booking = await this.unpaid.requireUnpaidBooking(
      customerId,
      input.bookingId,
    );

    const payment = await this.repo.findByOrder(
      booking.id,
      input.gatewayOrderId,
    );

    if (!payment) {
      throw new NotFoundException({
        code: ErrorCode.NOT_FOUND,
        message: 'No payment order found for this booking',
      });
    }

    if (payment.status === 'CAPTURED') {
      return { paymentId: payment.id, status: payment.status, replayed: true };
    }

    const details = await this.gateway.verifyPayment({
      orderId: input.gatewayOrderId,
      paymentId: input.gatewayPaymentId,
      signature: input.signature,
    });

    if (details.status === 'FAILED') {
      await this.repo.update(payment.id, {
        status: 'FAILED',
        gatewayPaymentId: input.gatewayPaymentId,
        failureReason: 'Signature or capture verification failed',
        rawPayload: details.raw as Prisma.InputJsonValue,
        idempotencyKey: input.idempotencyKey,
      });

      // The slot stays held until the cron releases it, so this says the
      // payment failed — not that the booking is gone (§3.9, "payment-related
      // messages"). The hold expiry sends its own message when it fires.
      await this.notifier.paymentFailed(
        booking.id,
        'The payment could not be verified.',
      );

      throw new BadRequestException({
        code: ErrorCode.VALIDATION_FAILED,
        message: 'Payment could not be verified',
      });
    }

    return this.settlement.settle({
      paymentId: payment.id,
      bookingId: booking.id,
      gatewayPaymentId: details.paymentId,
      method: details.method,
      raw: details.raw,
      idempotencyKey: input.idempotencyKey,
    });
  }
}
