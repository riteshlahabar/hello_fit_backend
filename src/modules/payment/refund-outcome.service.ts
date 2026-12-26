import { Injectable } from '@nestjs/common';
import type { Prisma } from '../../generated/prisma/client';
import { QUEUED_TRANSACTION } from '../../prisma/advisory-lock';
import { PrismaService } from '../../prisma/prisma.service';
import type { PreparedNotification } from '../notification/emit-input';
import { NotificationService } from '../notification/notification.service';
import type { GatewayRefund } from './gateway/payment-gateway';
import { lockBooking } from './refund-limit';
import { GATEWAY_FAILED, type FailedTry } from './refund-retry';
import { updateRefundStatus } from './refund-status';
import type { RefundTry } from './refund-tries.service';

/** Whoever may mark a booking paid may handle money that did not go back. */
const HANDLES_PAYMENTS = 'finance:edit';

type Told = Pick<RefundTry, 'bookingCode' | 'amount'>;

/** Writes down what came of a gateway refund. */
@Injectable()
export class RefundOutcomeService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationService,
  ) {}

  /**
   * The gateway has it. True whoever says so, and even if it is late. One it
   * has not finished is asked after at `askAt` (`pending-refund.service.ts`).
   */
  async sent(
    tried: RefundTry,
    refund: GatewayRefund,
    askAt: Date,
  ): Promise<void> {
    const isDone = refund.status === 'PROCESSED';
    const send = { nextTryAt: isDone ? null : askAt, openKey: null };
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

  /**
   * How a refund the gateway had taken ended there. Recorded once, whoever
   * says it first. One that failed gave nothing back and is not sent again.
   */
  async finished(refundId: string, isDone: boolean): Promise<void> {
    const { bookingId, amount, booking } =
      await this.prisma.refund.findUniqueOrThrow({
        where: { id: refundId },
        select: {
          bookingId: true,
          amount: true,
          booking: { select: { code: true } },
        },
      });
    const told = { bookingCode: booking.code, amount: Number(amount) };
    const bell = isDone ? null : await this.bell(told, GATEWAY_FAILED);
    const send = { nextTryAt: null, openKey: null };

    await this.record({ refundId, bookingId }, send, bell, async (tx) => {
      const { count } = await tx.refund.updateMany({
        where: { id: refundId, status: 'PROCESSING' },
        data: isDone
          ? { status: 'COMPLETED', processedAt: new Date() }
          : { status: 'FAILED', overrideReason: GATEWAY_FAILED },
      });
      return count > 0;
    });
  }

  private bell({ bookingCode, amount }: Told, reason: string) {
    return this.notifications.prepare('refund.failed', {
      admin: { permission: HANDLES_PAYMENTS },
      data: { bookingCode, amount: amount.toFixed(2), reason },
    });
  }

  /** The refund's new state, and the booking's payment status with it. */
  private async record(
    { refundId, bookingId }: Pick<RefundTry, 'refundId' | 'bookingId'>,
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
