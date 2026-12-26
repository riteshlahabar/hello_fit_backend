import {
  BadRequestException,
  Inject,
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ErrorCode } from '../../common/errors/error-codes';
import {
  PAYMENT_GATEWAY,
  type PaymentGateway,
} from './gateway/payment-gateway';
import { refundReport } from './gateway/refund-report';
import { PaymentSettlementService } from './payment-settlement.service';
import { PaymentRepository } from './payment.repository';
import { PendingRefundService } from './pending-refund.service';
import { willNeverSucceed } from './webhook-retry';
import { webhookEventId, type WebhookEvent } from './webhook-event-id';
import { WebhookEventRepository } from './webhook-event.repository';

/** Inbound gateway webhooks. */
@Injectable()
export class PaymentWebhookService {
  // Still the context these lines were always logged under.
  private readonly logger = new Logger('PaymentService');

  constructor(
    private readonly events: WebhookEventRepository,
    private readonly repo: PaymentRepository,
    private readonly settlement: PaymentSettlementService,
    private readonly pendingRefunds: PendingRefundService,
    @Inject(PAYMENT_GATEWAY) private readonly gateway: PaymentGateway,
  ) {}

  /**
   * Inbound gateway webhook. Signature is checked against the raw body, and
   * every event is recorded in `webhook_events` keyed on the provider's event
   * id — a replayed delivery is stored once and processed once (spec 8.1).
   *
   * One that fails is refused, so the gateway delivers it again and the stored
   * row is processed then.
   */
  async handleWebhook(
    rawBody: string,
    signature: string,
    eventIdHeader?: string,
  ) {
    if (!this.gateway.verifyWebhookSignature(rawBody, signature)) {
      this.logger.warn('Rejected webhook with an invalid signature');
      throw new BadRequestException({
        code: ErrorCode.VALIDATION_FAILED,
        message: 'Invalid webhook signature',
      });
    }

    const event = JSON.parse(rawBody) as WebhookEvent;

    const eventId = webhookEventId(eventIdHeader, event, rawBody);

    // Dedupe on (provider, eventId). A second delivery hits the unique index
    // and is acknowledged without being processed again.
    const existing = await this.events.find(this.gateway.name, eventId);

    if (existing?.processedAt) {
      this.logger.log(`Webhook ${eventId} already processed, ignoring`);
      return { received: true, duplicate: true };
    }

    const record =
      existing ??
      (await this.events.create({
        provider: this.gateway.name,
        eventId,
        eventType: event.event ?? 'unknown',
        payload: event as never,
        signature,
      }));

    try {
      await this.processWebhookEvent(event);

      await this.events.update(record.id, {
        processedAt: new Date(),
        attempts: { increment: 1 },
      });

      return { received: true, duplicate: false };
    } catch (error) {
      await this.events.update(record.id, {
        attempts: { increment: 1 },
        lastError: error instanceof Error ? error.message : String(error),
      });

      this.logger.error(
        `Webhook ${eventId} processing failed`,
        error instanceof Error ? error.stack : String(error),
      );

      if (willNeverSucceed(error, record.attempts + 1)) {
        return { received: true, duplicate: false, deferred: true };
      }

      throw new ServiceUnavailableException({
        code: ErrorCode.INTERNAL_ERROR,
        message: 'Event not processed. Please deliver it again.',
      });
    }
  }

  private async processWebhookEvent(event: WebhookEvent): Promise<void> {
    const refund = refundReport(event);
    if (refund) return this.pendingRefunds.reported(refund);
    if (event.event !== 'payment.captured') return;

    const entity = event.payload?.payment?.entity;
    if (!entity) return;

    const orderId = entity.order_id as string | undefined;
    const paymentId = entity.id as string | undefined;
    if (!orderId || !paymentId) return;

    const payment = await this.repo.findByGatewayOrder(orderId);

    if (!payment || payment.status === 'CAPTURED') return;

    await this.settlement.settle({
      paymentId: payment.id,
      bookingId: payment.bookingId,
      gatewayPaymentId: paymentId,
      method: entity.method as string | undefined,
      raw: entity,
    });
  }
}
