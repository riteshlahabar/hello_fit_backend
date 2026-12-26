import {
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
  type GatewayPaymentDetails,
  type PaymentGateway,
} from './gateway/payment-gateway';
import { orderIdempotencyKey } from './idempotency-key';
import { notVerified, paidTooLate, stillBeingConfirmed } from './payment-claim';
import { PaymentSettlementService } from './payment-settlement.service';
import { PaymentRepository } from './payment.repository';
import { UnpaidBookingService } from './unpaid-booking.service';

export interface ReportedPayment {
  bookingId: string;
  gatewayOrderId: string;
  gatewayPaymentId: string;
  signature: string;
  idempotencyKey?: string;
}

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
   * original result — the refusal too — instead of charging or confirming
   * twice. The webhook does the same work, so whichever arrives first wins and
   * the other is a no-op.
   *
   * Whoever settled it, a payment that came too late for its booking is not a
   * confirmation: the customer is told that the money goes back.
   */
  async verifyPayment(customerId: string, input: ReportedPayment) {
    const result = await this.confirm(customerId, input);

    const late = await this.repo.findLateRefund(input.bookingId);
    if (late) throw paidTooLate(late);
    return result;
  }

  private async confirm(customerId: string, input: ReportedPayment) {
    const idempotencyKey =
      input.idempotencyKey &&
      orderIdempotencyKey(input.gatewayOrderId, input.idempotencyKey);

    if (idempotencyKey) {
      const replay = await this.repo.findReplay(
        customerId,
        input.bookingId,
        idempotencyKey,
      );

      // Refused once and authorised since is not an answer yet: ask again.
      if (replay && replay.status !== 'AUTHORIZED') {
        this.logger.log(
          `Idempotent replay for key ${idempotencyKey} → payment ${replay.id}`,
        );
        if (replay.status === 'FAILED') throw notVerified();
        return { paymentId: replay.id, status: replay.status, replayed: true };
      }
    }

    const booking = await this.unpaid.requirePayable(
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
      return this.refuse(payment.id, booking.id, details, idempotencyKey);
    }

    if (details.status === 'AUTHORIZED') {
      return this.awaitCapture(payment.id, details);
    }

    return this.settlement.settle({
      paymentId: payment.id,
      bookingId: booking.id,
      gatewayPaymentId: details.paymentId,
      method: details.method,
      raw: details.raw,
      idempotencyKey,
    });
  }

  /**
   * The gateway holds the money and captures it by itself, usually within
   * seconds. The key is not stored: the same verify, sent again, asks again.
   */
  private async awaitCapture(paymentId: string, details: GatewayPaymentDetails) {
    const recorded = await this.repo.record(paymentId, ['CAPTURED'], {
      status: 'AUTHORIZED',
      gatewayPaymentId: details.paymentId,
      method: details.method,
      rawPayload: details.raw as Prisma.InputJsonValue,
    });

    if (recorded) throw stillBeingConfirmed();

    // The webhook captured it while we were asking.
    return { paymentId, status: 'CAPTURED' as const, replayed: true };
  }

  private async refuse(
    paymentId: string,
    bookingId: string,
    details: GatewayPaymentDetails,
    idempotencyKey?: string,
  ) {
    const { refusal } = details;
    const recorded = await this.repo.record(
      paymentId,
      // A report that proves nothing cannot undo what the gateway confirmed.
      refusal ? ['CAPTURED', 'AUTHORIZED'] : ['CAPTURED'],
      {
        status: 'FAILED',
        // Unique, so an unproven id is not written here: it could be another
        // payment's, and that one could then never be settled.
        ...(refusal ? {} : { gatewayPaymentId: details.paymentId }),
        failureReason: refusal ?? 'Signature or capture verification failed',
        rawPayload: details.raw as Prisma.InputJsonValue,
        idempotencyKey,
      },
    );

    // The slot stays held until the cron releases it, so this says the
    // payment failed — not that the booking is gone (§3.9, "payment-related
    // messages"). The hold expiry sends its own message when it fires.
    if (recorded) {
      await this.notifier.paymentFailed(
        bookingId,
        'The payment could not be verified.',
      );
    }

    throw notVerified();
  }
}
