import { Inject, Injectable, Logger } from '@nestjs/common';
import { NotificationService } from '../notification/notification.service';
import { SettingsService } from '../settings/settings.service';
import {
  PAYMENT_GATEWAY,
  RefundRefused,
  type GatewayRefund,
  type PaymentGateway,
} from './gateway/payment-gateway';
import { RefundOutcomeService } from './refund-outcome.service';
import { GATEWAY_FAILED, failedTry } from './refund-retry';
import { RefundTriesService, type RefundTry } from './refund-tries.service';

/** Whoever may mark a booking paid may handle money that did not go back. */
const HANDLES_PAYMENTS = 'finance:edit';

/**
 * Sends a recorded refund back to the card or UPI it was paid with.
 *
 * Outside the cancellation's transaction: a slow provider must not hold a
 * database transaction open, and the refund row already records the intent.
 * What fails here is tried again by `refund-retry.service.ts`.
 */
@Injectable()
export class SourceRefundService {
  private readonly logger = new Logger(SourceRefundService.name);

  constructor(
    private readonly tries: RefundTriesService,
    private readonly outcomes: RefundOutcomeService,
    private readonly settings: SettingsService,
    private readonly notifications: NotificationService,
    @Inject(PAYMENT_GATEWAY) private readonly gateway: PaymentGateway,
  ) {}

  /**
   * The first try, for the request that made the refund. It never throws: the
   * refund is recorded, and one that was not sent is sent by the job.
   */
  async send(refundId: string): Promise<void> {
    try {
      const now = new Date();
      const tried = await this.tries.claim(refundId, now, true);
      if (tried) await this.attempt(tried, now);
    } catch (error) {
      this.logError(`Refund ${refundId} was interrupted`, error);
    }
  }

  /** One more try, if it is due and no other process has it. */
  async retry(refundId: string, now: Date): Promise<void> {
    const tried = await this.tries.claim(refundId, now);
    if (tried) await this.attempt(tried, now);
  }

  private async attempt(tried: RefundTry, now: Date): Promise<void> {
    let refund: GatewayRefund;
    try {
      refund = await this.ask(tried);
    } catch (error) {
      await this.fail(tried, error, now);
      return;
    }
    // Not inside the `try`: money that went must never be recorded as failed.
    await this.outcomes.sent(tried, refund);
  }

  /**
   * What an earlier try may have done comes first: it can have reached the
   * gateway though we know of no answer. For the same reason a final refusal
   * ("fully refunded already") is believed only once it shows no refund of ours.
   */
  private async ask(tried: RefundTry): Promise<GatewayRefund> {
    const made = tried.number > 1 ? await this.find(tried) : null;
    if (made) return made;
    if (tried.stop) throw new RefundRefused(tried.stop, true);

    try {
      return completed(await this.gateway.refund(tried));
    } catch (error) {
      const isFinal = error instanceof RefundRefused && error.permanent;
      const late = isFinal ? await this.find(tried) : null;
      if (late) return late;
      throw error;
    }
  }

  private async find(tried: RefundTry): Promise<GatewayRefund | null> {
    if (!tried.paymentId) return null;
    const refund = await this.gateway.findRefund(tried);
    return refund && completed(refund);
  }

  private async fail(
    tried: RefundTry,
    error: unknown,
    now: Date,
  ): Promise<void> {
    const outcome = failedTry(
      error,
      tried.number,
      this.settings.get('refundRetry'),
      now,
    );
    const isRecorded = await this.outcomes.failed(tried, outcome);
    this.logError(
      `Refund ${tried.refundId}, try ${tried.number}: ${outcome.reason}`,
      error,
    );
    if (!isRecorded || outcome.nextTryAt) return;

    // Only the try that ended it gets here, so they are told once.
    try {
      await this.notifications.emit('refund.failed', {
        admin: { permission: HANDLES_PAYMENTS },
        data: {
          bookingCode: tried.bookingCode,
          amount: tried.amount.toFixed(2),
          reason: outcome.reason,
        },
      });
    } catch (unsent) {
      this.logError(`Nobody was told of refund ${tried.refundId}`, unsent);
    }
  }

  private logError(text: string, error: unknown): void {
    this.logger.error(text, error instanceof Error ? error.stack : String(error));
  }
}

/** A refund the gateway made and then could not carry out gave nothing back. */
function completed(refund: GatewayRefund): GatewayRefund {
  if (refund.status === 'FAILED') throw new RefundRefused(GATEWAY_FAILED, true);
  return refund;
}
