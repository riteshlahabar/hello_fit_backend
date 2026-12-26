import { BadRequestException, Inject, Injectable } from '@nestjs/common';
import { ErrorCode } from '../../common/errors/error-codes';
import { SettingsService } from '../settings/settings.service';
import {
  PAYMENT_GATEWAY,
  type PaymentGateway,
} from './gateway/payment-gateway';
import {
  OrderOpeningRepository,
  type OrderOpening,
} from './order-opening.repository';
import { UnpaidBookingService } from './unpaid-booking.service';

/** How often a request looks whether the other one has its order. */
const LOOK_AGAIN_MS = 200;

/** Opening a gateway order. */
@Injectable()
export class PaymentOrderService {
  constructor(
    private readonly openings: OrderOpeningRepository,
    private readonly unpaid: UnpaidBookingService,
    private readonly settings: SettingsService,
    @Inject(PAYMENT_GATEWAY) private readonly gateway: PaymentGateway,
  ) {}

  /**
   * Creates a gateway order for an unpaid booking. Reuses an existing CREATED
   * payment row rather than opening a second order, so a customer who
   * backgrounds the app and returns, or taps twice, does not end up with two
   * orders against one booking.
   *
   * Of requests that come together one asks the gateway and the others wait
   * for it. They check the booking again each time: it may be paid meanwhile.
   */
  async createOrder(customerId: string, bookingId: string) {
    const seconds = this.settings.get('payment').orderOpeningSeconds;

    for (;;) {
      const booking = await this.requirePayable(customerId, bookingId);
      // Twice the time the gateway gets, so one still at work is never taken over.
      const cutShortBefore = new Date(Date.now() - 2 * seconds * 1000);
      const opening = await this.openings.claim(
        bookingId,
        {
          gateway: this.gateway.name === 'RAZORPAY' ? 'RAZORPAY' : 'MANUAL',
          amount: Number(booking.payable),
        },
        cutShortBefore,
      );
      const orderId = opening.isMine
        ? await this.open(booking, opening, seconds * 1000)
        : opening.gatewayOrderId;

      if (orderId) {
        return {
          paymentId: opening.id,
          orderId,
          amount: Number(opening.amount),
          currency: 'INR',
          publicKey: this.gateway.publicKey(),
          gateway: this.gateway.name,
        };
      }
      await new Promise((resolve) => setTimeout(resolve, LOOK_AGAIN_MS));
    }
  }

  private async requirePayable(customerId: string, bookingId: string) {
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
    return booking;
  }

  /** Null when somebody else took the opening over meanwhile. */
  private async open(
    booking: { id: string; code: string },
    opening: OrderOpening,
    timeoutMs: number,
  ): Promise<string | null> {
    try {
      const { orderId } = await this.gateway.createOrder({
        amount: Number(opening.amount),
        currency: 'INR',
        receipt: booking.code,
        notes: { bookingId: booking.id, bookingCode: booking.code },
        timeoutMs,
      });
      return (await this.openings.opened(opening, orderId)) ? orderId : null;
    } catch (error) {
      await this.openings.abandon(opening);
      throw error;
    }
  }
}
