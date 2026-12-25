import { Inject, Injectable, Logger } from '@nestjs/common';
import { devSettlementFor } from './dev-settle';
import {
  PAYMENT_GATEWAY,
  type PaymentGateway,
} from './gateway/payment-gateway';
import { PaymentOrderService } from './payment-order.service';
import { PaymentVerifyService } from './payment-verify.service';

/** The development settlement. */
@Injectable()
export class PaymentDevSettleService {
  // Still the context these lines were always logged under.
  private readonly logger = new Logger('PaymentService');

  constructor(
    private readonly orders: PaymentOrderService,
    private readonly verification: PaymentVerifyService,
    @Inject(PAYMENT_GATEWAY) private readonly gateway: PaymentGateway,
  ) {}

  /**
   * Settles a booking with no gateway involved, on a machine that has no
   * gateway credentials. A 403 whenever a real gateway is configured — see
   * `dev-settle.ts` for why the signing cannot happen in the browser.
   */
  async devSettle(customerId: string, bookingId: string) {
    const order = await this.orders.createOrder(customerId, bookingId);
    const settlement = devSettlementFor(this.gateway, order.orderId);

    this.logger.warn(
      `Development settlement for booking ${bookingId} — no gateway configured`,
    );

    return this.verification.verifyPayment(customerId, {
      bookingId,
      gatewayOrderId: order.orderId,
      gatewayPaymentId: settlement.gatewayPaymentId,
      signature: settlement.signature,
      idempotencyKey: settlement.idempotencyKey,
    });
  }
}
