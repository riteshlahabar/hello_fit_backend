import { BadRequestException, Inject, Injectable } from '@nestjs/common';
import { ErrorCode } from '../../common/errors/error-codes';
import {
  PAYMENT_GATEWAY,
  type PaymentGateway,
} from './gateway/payment-gateway';
import { PaymentRepository } from './payment.repository';
import { UnpaidBookingService } from './unpaid-booking.service';

/** Opening a gateway order. */
@Injectable()
export class PaymentOrderService {
  constructor(
    private readonly repo: PaymentRepository,
    private readonly unpaid: UnpaidBookingService,
    @Inject(PAYMENT_GATEWAY) private readonly gateway: PaymentGateway,
  ) {}

  /**
   * Creates a gateway order for an unpaid booking. Reuses an existing CREATED
   * payment row rather than opening a second order, so a customer who
   * backgrounds the app and returns does not end up with two orders against
   * one booking.
   */
  async createOrder(customerId: string, bookingId: string) {
    const booking = await this.unpaid.requireUnpaidBooking(
      customerId,
      bookingId,
    );

    if (Number(booking.payable) <= 0) {
      throw new BadRequestException({
        code: ErrorCode.VALIDATION_FAILED,
        message:
          'Nothing to pay for this booking. Confirm it from your wallet balance instead.',
      });
    }

    await this.unpaid.assertNothingPending(bookingId);

    const existing = await this.repo.findLatest(bookingId, 'CREATED');

    if (existing?.gatewayOrderId) {
      return {
        paymentId: existing.id,
        orderId: existing.gatewayOrderId,
        amount: Number(existing.amount),
        currency: 'INR',
        publicKey: this.gateway.publicKey(),
        gateway: this.gateway.name,
      };
    }

    const order = await this.gateway.createOrder({
      amount: Number(booking.payable),
      currency: 'INR',
      receipt: booking.code,
      notes: { bookingId: booking.id, bookingCode: booking.code },
    });

    const payment = await this.repo.create({
      bookingId: booking.id,
      gateway: this.gateway.name === 'RAZORPAY' ? 'RAZORPAY' : 'MANUAL',
      gatewayOrderId: order.orderId,
      amount: Number(booking.payable),
      status: 'CREATED',
    });

    return {
      paymentId: payment.id,
      orderId: order.orderId,
      amount: order.amount,
      currency: order.currency,
      publicKey: order.publicKey,
      gateway: this.gateway.name,
    };
  }
}
