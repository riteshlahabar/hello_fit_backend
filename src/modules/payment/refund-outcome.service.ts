import { Injectable } from '@nestjs/common';
import type { Prisma } from '../../generated/prisma/client';
import { QUEUED_TRANSACTION } from '../../prisma/advisory-lock';
import { PrismaService } from '../../prisma/prisma.service';
import type { GatewayRefund } from './gateway/payment-gateway';
import { lockBooking } from './refund-limit';
import type { FailedTry } from './refund-retry';
import { updateRefundStatus } from './refund-status';
import type { RefundTry } from './refund-tries.service';

/** Writes down what came of one try at a gateway refund. */
@Injectable()
export class RefundOutcomeService {
  constructor(private readonly prisma: PrismaService) {}

  /** The gateway has it. True whoever says so, and even if it is late. */
  async sent(tried: RefundTry, refund: GatewayRefund): Promise<void> {
    const isDone = refund.status === 'PROCESSED';
    await this.record(tried, { nextTryAt: null, openKey: null }, async (tx) => {
      const { count } = await tx.refund.updateMany({
        where: { id: tried.refundId, status: { not: 'COMPLETED' } },
        data: {
          gatewayRefundId: refund.refundId,
          status: isDone ? 'COMPLETED' : 'PROCESSING',
          processedAt: isDone ? new Date() : null,
          overrideReason: null,
        },
      });
      return count > 0;
    });
  }

  /** False when a later try, or the gateway, has already said otherwise. */
  failed(tried: RefundTry, outcome: FailedTry): Promise<boolean> {
    const { nextTryAt, isUnsure, reason } = outcome;
    const key = isUnsure ? {} : { openKey: null };
    return this.record(tried, { nextTryAt, ...key }, async (tx) => {
      const { count } = await tx.refund.updateMany({
        where: {
          id: tried.refundId,
          status: 'PENDING',
          send: { tries: tried.number },
        },
        data: { status: 'FAILED', overrideReason: reason },
      });
      return count > 0;
    });
  }

  /** The refund's new state, and the booking's payment status with it. */
  private record(
    { refundId, bookingId }: RefundTry,
    send: Prisma.RefundSendUpdateInput,
    write: (tx: Prisma.TransactionClient) => Promise<boolean>,
  ): Promise<boolean> {
    return this.prisma.$transaction(async (tx) => {
      await lockBooking(tx, bookingId);
      if (!(await write(tx))) return false;
      await tx.refundSend.update({ where: { refundId }, data: send });
      await updateRefundStatus(tx, bookingId);
      return true;
    }, QUEUED_TRANSACTION);
  }
}
