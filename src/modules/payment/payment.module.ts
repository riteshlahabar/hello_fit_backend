import { Logger, Module } from '@nestjs/common';
import { AdminCancelController } from './admin-cancel.controller';
import { AdminCancelService } from './admin-cancel.service';
import { AdminPaymentController } from './admin-payment.controller';
import { BillingController } from './billing.controller';
import { BillingRepository } from './billing.repository';
import { BillingService } from './billing.service';
import { AdminPaymentService } from './admin-payment.service';
import { ConfigService } from '@nestjs/config';
import { BookingModule } from '../booking/booking.module';
import { CouponModule } from '../coupon/coupon.module';
import { WalletModule } from '../wallet/wallet.module';
import { ManualGateway } from './gateway/manual.gateway';
import { PAYMENT_GATEWAY } from './gateway/payment-gateway';
import { RazorpayClient } from './gateway/razorpay.client';
import { RazorpayGateway } from './gateway/razorpay.gateway';
import { InvoiceService } from './invoice.service';
import { LatePaymentService } from './late-payment.service';
import { OrderOpeningRepository } from './order-opening.repository';
import { PaymentDevSettleService } from './payment-dev-settle.service';
import { PaymentNewsService } from './payment-news.service';
import { PaymentOrderService } from './payment-order.service';
import { PaymentSettlementService } from './payment-settlement.service';
import { PaymentVerifyService } from './payment-verify.service';
import { PaymentWalletService } from './payment-wallet.service';
import { WebhookController } from './payment-webhook.controller';
import { PaymentWebhookService } from './payment-webhook.service';
import { PaymentController } from './payment.controller';
import { PaymentRepository } from './payment.repository';
import { PaymentService } from './payment.service';
import { ReceiptController } from './receipt/receipt.controller';
import { ReceiptRepository } from './receipt/receipt.repository';
import { ReceiptService } from './receipt/receipt.service';
import { NotificationModule } from '../notification/notification.module';
import { PendingRefundService } from './pending-refund.service';
import { RefundOutcomeService } from './refund-outcome.service';
import { RefundRetryService } from './refund-retry.service';
import { RefundTriesService } from './refund-tries.service';
import { RefundService } from './refund.service';
import { SessionCanceller } from './session-canceller';
import { SourceRefundService } from './source-refund.service';
import { UnpaidBookingService } from './unpaid-booking.service';
import { UntoldPaymentRepository } from './untold-payment.repository';
import { WebhookEventRepository } from './webhook-event.repository';
import type { EnvVars } from '../../config/env.validation';

/**
 * Picks the gateway from configuration. Razorpay when credentials exist,
 * otherwise the development stand-in — and in production a missing key is a
 * boot failure rather than a silent fallback to a fake gateway.
 */
const gatewayProvider = {
  provide: PAYMENT_GATEWAY,
  inject: [ConfigService, RazorpayGateway, ManualGateway],
  useFactory: (
    config: ConfigService<EnvVars, true>,
    razorpay: RazorpayGateway,
    manual: ManualGateway,
  ) => {
    const logger = new Logger('PaymentGateway');
    const configured = Boolean(
      config.get('RAZORPAY_KEY_ID', { infer: true }) &&
        config.get('RAZORPAY_KEY_SECRET', { infer: true }),
    );

    if (configured) {
      logger.log('Using Razorpay');
      return razorpay;
    }

    if (config.get('NODE_ENV', { infer: true }) === 'production') {
      throw new Error(
        'RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET are required in production',
      );
    }

    logger.warn(
      'No Razorpay credentials — using the development gateway. Payments are simulated.',
    );
    return manual;
  },
};

@Module({
  imports: [BookingModule, CouponModule, NotificationModule, WalletModule],
  controllers: [
    AdminCancelController,
    AdminPaymentController,
    BillingController,
    ReceiptController,
    PaymentController,
    WebhookController,
  ],
  providers: [
    AdminCancelService,
    AdminPaymentService,
    BillingService,
    BillingRepository,
    ReceiptService,
    ReceiptRepository,
    PaymentService,
    PaymentRepository,
    UnpaidBookingService,
    OrderOpeningRepository,
    PaymentOrderService,
    PaymentDevSettleService,
    PaymentVerifyService,
    PaymentWalletService,
    PaymentSettlementService,
    LatePaymentService,
    PaymentNewsService,
    UntoldPaymentRepository,
    PaymentWebhookService,
    WebhookEventRepository,
    RefundService,
    RefundOutcomeService,
    PendingRefundService,
    RefundRetryService,
    RefundTriesService,
    SessionCanceller,
    SourceRefundService,
    InvoiceService,
    RazorpayClient,
    RazorpayGateway,
    ManualGateway,
    gatewayProvider,
  ],
  exports: [PaymentService, RefundService],
})
export class PaymentModule {}
