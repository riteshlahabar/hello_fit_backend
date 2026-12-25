import {
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { ErrorCode } from '../../common/errors/error-codes';
import { toPaise, toRupees } from '../booking/paid-share';
import { wasPaid } from '../booking/paid-status';
import { CouponService } from '../coupon/coupon.service';
import type { AdminActor } from '../instructor/instructor-actor';
import { SettingsService } from '../settings/settings.service';
import { planAdminCancel, type PlannedCancel } from './admin-cancel.plan';
import { earlierRefunds, lockBooking } from './refund-limit';
import { updateRefundStatus } from './refund-status';
import { SessionCanceller } from './session-canceller';
import type { Prisma } from '../../generated/prisma/client';

const total = (amounts: number[]): number =>
  toRupees(amounts.reduce((sum, amount) => sum + toPaise(amount), 0));

/**
 * Admin cancellation (PDF 6.6, "permitted administrative status actions").
 *
 * Cancels every session still to be delivered and, when the booking was paid,
 * gives back all that was paid for them, GST included, to the wallet (client,
 * 24-12-2026). A completed session is not refunded.
 *
 * **One transaction with the booking locked.** A second click, or a customer
 * cancelling at the same moment, waits for it and then finds nothing left; and
 * whatever fails, no session is cancelled without its refund.
 */
@Injectable()
export class AdminCancelService {
  private readonly logger = new Logger(AdminCancelService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly settings: SettingsService,
    private readonly coupons: CouponService,
    private readonly canceller: SessionCanceller,
  ) {}

  /** What Cancel would do, for the dialog that asks. Changes nothing. */
  async preview(bookingId: string) {
    const { booking, plan } = await this.plan(this.prisma, bookingId);

    return {
      cancellableSessions: plan.length,
      refundAmount: total(plan.map((step) => step.amount)),
      paid: wasPaid(booking.paymentStatus),
    };
  }

  async cancel(bookingId: string, reason: string, actor: AdminActor) {
    const result = await this.prisma.$transaction(
      async (tx) => {
        await lockBooking(tx, bookingId);
        const { booking, plan } = await this.plan(tx, bookingId);

        if (plan.length === 0) {
          throw new ConflictException({
            code: ErrorCode.VALIDATION_FAILED,
            message:
              'Every session on this booking is already finished or cancelled',
          });
        }

        const refundAmount = await this.cancelAll(tx, booking, plan, reason, actor);
        const paid = wasPaid(booking.paymentStatus);

        // A coupon paid with is used up; one on a booking that was never paid
        // goes back when the whole booking is cancelled (PDF 6.9).
        if (booking.couponId && !paid && plan.length === booking.sessions.length) {
          await this.coupons.release(tx, booking.couponId);
        }

        await tx.booking.update({
          where: { id: booking.id },
          data: { cancelReason: reason },
        });
        const paymentStatus = await updateRefundStatus(tx, booking.id);

        const done = { cancelledSessions: plan.length, refundAmount, paymentStatus };
        await this.audit(tx, booking, done, reason, actor);
        return { id: booking.id, code: booking.code, paid, ...done };
      },
      // A long package writes several rows for each session.
      { timeout: 30_000, maxWait: 10_000 },
    );

    this.logger.log(
      `Booking ${result.code} cancelled by admin ${actor.adminUserId}: ${result.cancelledSessions} session(s), refund ${result.refundAmount}`,
    );
    return result;
  }

  private async cancelAll(
    tx: Prisma.TransactionClient,
    booking: Awaited<ReturnType<AdminCancelService['load']>>,
    plan: PlannedCancel[],
    reason: string,
    actor: AdminActor,
  ): Promise<number> {
    const amounts: number[] = [];

    for (const { session, outcome } of plan) {
      const { amount } = await this.canceller.cancel(tx, {
        session,
        booking: { ...booking, paid: wasPaid(booking.paymentStatus) },
        cancelledBy: 'ADMIN',
        actorId: actor.adminUserId,
        actorType: 'ADMIN',
        reason,
        outcome,
        mode: outcome.mode,
      });
      amounts.push(amount);
    }

    return total(amounts);
  }

  private async plan(db: Prisma.TransactionClient, bookingId: string) {
    const booking = await this.load(db, bookingId);
    const plan = planAdminCancel(
      booking,
      await earlierRefunds(db, bookingId),
      this.settings.get('refundSlabs'),
    );
    return { booking, plan };
  }

  private async load(db: Prisma.TransactionClient, bookingId: string) {
    const booking = await db.booking.findFirst({
      where: { id: bookingId, deletedAt: null },
      select: {
        id: true,
        code: true,
        customerId: true,
        couponId: true,
        payable: true,
        paymentStatus: true,
        sessions: {
          orderBy: { sequence: 'asc' },
          select: {
            id: true,
            status: true,
            sessionValue: true,
            sessionDate: true,
            fromMinute: true,
            checkIn: { select: { id: true } },
          },
        },
      },
    });

    if (!booking) {
      throw new NotFoundException({
        code: ErrorCode.NOT_FOUND,
        message: 'Booking not found',
      });
    }
    return booking;
  }

  /** In the transaction, not through `AuditService`, which swallows a failure. */
  private async audit(
    tx: Prisma.TransactionClient,
    booking: { id: string; paymentStatus: string },
    after: Prisma.InputJsonObject,
    reason: string,
    actor: AdminActor,
  ) {
    await tx.auditLog.create({
      data: {
        adminUserId: actor.adminUserId,
        action: 'booking.cancelled',
        entityType: 'Booking',
        entityId: booking.id,
        before: { paymentStatus: booking.paymentStatus },
        after,
        reason,
        ipAddress: actor.ipAddress,
        requestId: actor.requestId,
      },
    });
  }
}
