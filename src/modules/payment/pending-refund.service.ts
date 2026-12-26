import { Inject, Injectable, Logger } from '@nestjs/common';
import type { Prisma } from '../../generated/prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { SettingsService } from '../settings/settings.service';
import {
  PAYMENT_GATEWAY,
  type PaymentGateway,
} from './gateway/payment-gateway';
import type { RefundReport } from './gateway/refund-report';
import { RefundOutcomeService } from './refund-outcome.service';
import { minutesAfter } from './refund-retry';

/**
 * Refunds the gateway took and has not finished: `PROCESSING`. Its webhook
 * says how each ended, and the job asks as well, because the webhook may not
 * be set up for refunds. Nothing here sends money.
 *
 * Only refunds with a `refund_sends` row, as in the job that sends them.
 */
@Injectable()
export class PendingRefundService {
  private readonly logger = new Logger(PendingRefundService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly settings: SettingsService,
    private readonly outcomes: RefundOutcomeService,
    @Inject(PAYMENT_GATEWAY) private readonly gateway: PaymentGateway,
  ) {}

  /** Refunds to ask after now, the longest waiting first. */
  async due(now: Date, limit: number): Promise<string[]> {
    const rows = await this.prisma.refundSend.findMany({
      where: isDue(now),
      orderBy: { nextTryAt: 'asc' },
      take: limit,
      select: { refundId: true },
    });
    return rows.map((row) => row.refundId);
  }

  /** Asks the gateway, unless another process is doing so. */
  async ask(refundId: string, now: Date): Promise<void> {
    const { askPendingEveryMinutes } = this.settings.get('refundRetry');
    const { count } = await this.prisma.refundSend.updateMany({
      where: { refundId, ...isDue(now) },
      data: { nextTryAt: minutesAfter(now, askPendingEveryMinutes) },
    });
    if (count === 0) return;

    const send = await this.prisma.refundSend.findUniqueOrThrow({
      where: { refundId },
      select: { gatewayPaymentId: true },
    });
    const found = await this.gateway.findRefund({
      refundId,
      paymentId: send.gatewayPaymentId ?? '',
    });
    if (!found) {
      this.logger.warn(`The gateway does not know refund ${refundId} any more`);
      return;
    }
    if (found.status === 'PENDING') return;
    await this.outcomes.finished(refundId, found.status === 'PROCESSED');
  }

  /**
   * What the webhook says. One that is not ours, or is finished already, is
   * ignored. It never throws: the job asks after the same refund anyway.
   */
  async reported(report: RefundReport): Promise<void> {
    const { gatewayRefundId, gatewayPaymentId, isDone } = report;
    try {
      const refund = await this.prisma.refund.findFirst({
        where: { gatewayRefundId, status: 'PROCESSING', send: { gatewayPaymentId } },
        select: { id: true },
      });
      if (refund) await this.outcomes.finished(refund.id, isDone);
      else this.logger.log(`No refund is waiting for ${gatewayRefundId}`);
    } catch (error) {
      this.logger.error(
        `What became of ${gatewayRefundId} was not recorded; the job will ask`,
        error instanceof Error ? error.stack : String(error),
      );
    }
  }
}

/** No time set: it was left on its way before anybody asked. */
const isDue = (now: Date) =>
  ({
    refund: { status: 'PROCESSING' },
    gatewayPaymentId: { not: null },
    OR: [{ nextTryAt: null }, { nextTryAt: { lte: now } }],
  }) satisfies Prisma.RefundSendWhereInput;
