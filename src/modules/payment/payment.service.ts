import { Injectable } from '@nestjs/common';
import { PaymentDevSettleService } from './payment-dev-settle.service';
import { PaymentOrderService } from './payment-order.service';
import { PaymentVerifyService } from './payment-verify.service';
import { PaymentWalletService } from './payment-wallet.service';
import { PaymentWebhookService } from './payment-webhook.service';

/**
 * What the controllers inject for payments. No rules here: each call goes to
 * the one service that owns it, and the comments live there.
 */
@Injectable()
export class PaymentService {
  constructor(
    private readonly orders: PaymentOrderService,
    private readonly development: PaymentDevSettleService,
    private readonly verification: PaymentVerifyService,
    private readonly walletPayments: PaymentWalletService,
    private readonly webhooks: PaymentWebhookService,
  ) {}

  createOrder(customerId: string, bookingId: string) {
    return this.orders.createOrder(customerId, bookingId);
  }

  devSettle(customerId: string, bookingId: string) {
    return this.development.devSettle(customerId, bookingId);
  }

  verifyPayment(
    customerId: string,
    input: Parameters<PaymentVerifyService['verifyPayment']>[1],
  ) {
    return this.verification.verifyPayment(customerId, input);
  }

  payFromWallet(customerId: string, bookingId: string) {
    return this.walletPayments.payFromWallet(customerId, bookingId);
  }

  handleWebhook(rawBody: string, signature: string, eventIdHeader?: string) {
    return this.webhooks.handleWebhook(rawBody, signature, eventIdHeader);
  }
}
