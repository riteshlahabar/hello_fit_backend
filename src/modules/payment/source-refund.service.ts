import { Inject, Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { PAYMENT_GATEWAY, type PaymentGateway } from './gateway/payment-gateway';
import { lockBooking } from './refund-limit';
import { updateRefundStatus } from './refund-status';
import type { Prisma } from '../../generated/prisma/client';

/**
 * Sends a recorded refund back to the card or UPI it was paid with.
 *
 * Outside the cancellation's transaction: a slow provider must not hold a
 * database transaction open, and the refund row already records the intent,
 * so a failure is recoverable.
 */
@Injectable()
export class SourceRefundService {
  private readonly logger = new Logger(SourceRefundService.name);

  constructor(
    private readonly prisma: PrismaService,
    @Inject(PAYMENT_GATEWAY) private readonly gateway: PaymentGateway,
  ) {}

  /** `paidWith` when the caller knows which payment, not just the latest. */
  async send(
    refundId: string,
    bookingId: string,
    amount: number,
    paidWith?: string,
  ): Promise<void> {
    const payment = await this.prisma.payment.findFirst({
      where: {
        bookingId,
        status: 'CAPTURED',
        gatewayPaymentId: paidWith ?? { not: null },
      },
      orderBy: { paidAt: 'desc' },
      select: { gatewayPaymentId: true },
    });

    if (!payment?.gatewayPaymentId) {
      await this.record(refundId, bookingId, {
        status: 'FAILED',
        overrideReason:
          'No captured gateway payment found to refund against. Needs manual handling.',
      });
      this.logger.error(`Refund ${refundId}: no gateway payment to refund against`);
      return;
    }

    try {
      const sent = await this.gateway.refund({
        paymentId: payment.gatewayPaymentId,
        amount,
        notes: { refundId },
      });

      await this.record(refundId, bookingId, {
        gatewayRefundId: sent.refundId,
        status: sent.status === 'PROCESSED' ? 'COMPLETED' : 'PROCESSING',
        ...(sent.status === 'PROCESSED' ? { processedAt: new Date() } : {}),
      });
    } catch (error) {
      await this.record(refundId, bookingId, {
        status: 'FAILED',
        overrideReason:
          error instanceof Error ? error.message : 'Gateway refund failed',
      });
      this.logger.error(
        `Refund ${refundId} failed at the gateway`,
        error instanceof Error ? error.stack : String(error),
      );
    }
  }

  /** The refund's new state, and the booking's payment status with it. */
  private async record(
    refundId: string,
    bookingId: string,
    data: Prisma.RefundUpdateInput,
  ): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      await lockBooking(tx, bookingId);
      await tx.refund.update({ where: { id: refundId }, data });
      await updateRefundStatus(tx, bookingId);
    });
  }
}
