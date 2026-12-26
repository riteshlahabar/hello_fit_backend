import { Injectable } from '@nestjs/common';
import type { Prisma } from '../../generated/prisma/client';
import { QUEUED_TRANSACTION } from '../../prisma/advisory-lock';
import { PrismaService } from '../../prisma/prisma.service';
import type { PreparedNotification } from '../notification/emit-input';
import { NotificationService } from '../notification/notification.service';
import type { GatewayRefund } from './gateway/payment-gateway';
import { lockBooking } from './refund-limit';
import type { FailedTry } from './refund-retry';
import { updateRefundStatus } from './refund-status';
import type { RefundTry } from './refund-tries.service';

/** Whoever may mark a booking paid may handle money that did not go back. */
const HANDLES_PAYMENTS = 'finance:edit';

/** Writes down what came of one try at a gateway refund. */
@Injectable()
export class RefundOutcomeService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationService,
  ) {}

  /** The gateway has it. True whoever says so, and even if it is late. */
  async sent(tried: RefundTry, refund: GatewayRefund): Promise<void> {
    const isDone = refund.status === 'PROCESSED';
    const send = { nextTryAt: null, openKey: null };
    await this.record(tried, send, null, async (tx) => {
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

  /**
   * Nothing is written when a later try, or the gateway, has already said
   * otherwise. The one that ends it tells the admins, in the same transaction:
   * a refund is never given up without their knowing.
   */
  async failed(tried: RefundTry, outcome: FailedTry): Promise<void> {
    const { nextTryAt, isUnsure, reason } = outcome;
    const key = isUnsure ? {} : { openKey: null };
    const bell = nextTryAt ? null : await this.bell(tried, reason);
    const send = { nextTryAt, ...key };
    await this.record(tried, send, bell, async (tx) => {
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

  private bell({ bookingCode, amount }: RefundTry, reason: string) {
    return this.notifications.prepare('refund.failed', {
      admin: { permission: HANDLES_PAYMENTS },
      data: { bookingCode, amount: amount.toFixed(2), reason },
    });
  }

  /** The refund's new state, and the booking's payment status with it. */
  private async record(
    { refundId, bookingId }: RefundTry,
    send: Prisma.RefundSendUpdateInput,
    bell: PreparedNotification | null,
    write: (tx: Prisma.TransactionClient) => Promise<boolean>,
  ): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      await lockBooking(tx, bookingId);
      if (!(await write(tx))) return;
      await tx.refundSend.update({ where: { refundId }, data: send });
      await updateRefundStatus(tx, bookingId);
      if (bell) await this.notifications.write(bell, tx);
    }, QUEUED_TRANSACTION);
  }
}
