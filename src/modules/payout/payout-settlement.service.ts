import { Injectable, Logger } from '@nestjs/common';
import { PayoutLookupService } from './payout-lookup.service';
import { PayoutRepository } from './payout.repository';
import { AuditService } from '../audit/audit.service';
import { NotificationService } from '../notification/notification.service';
import { assertStillCurrent, assertTransition } from './payout-transition';
import type { FailPayoutDto, MarkPayoutPaidDto } from './dto/payout.dto';
import type { AdminActor } from '../instructor/instructor-actor';

/** How a transfer ended: settled with a UTR, or bounced. */
@Injectable()
export class PayoutSettlementService {
  // Still the context these lines were always logged under.
  private readonly logger = new Logger('PayoutService');

  constructor(
    private readonly repo: PayoutRepository,
    private readonly lookup: PayoutLookupService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationService,
  ) {}

  /**
   * Records a settled transfer. This is the only place earnings become `PAID`,
   * and it happens in the same transaction as the payout — an earning left
   * `PAYABLE` under a paid payout would be picked up by the next batch and paid
   * a second time.
   */
  async markPaid(payoutId: string, dto: MarkPayoutPaidDto, actor: AdminActor) {
    const payout = await this.lookup.requirePayout(payoutId);
    assertTransition(payout.status, 'PAID');

    const updated = assertStillCurrent(
      await this.repo.markPaid({
        payoutId,
        from: payout.status,
        utr: dto.utr,
        paidAt: dto.paidAt ? new Date(dto.paidAt) : new Date(),
      }),
    );

    await this.audit.record({
      adminUserId: actor.adminUserId,
      action: 'payout.paid',
      entityType: 'Payout',
      entityId: payoutId,
      before: { status: payout.status },
      after: {
        status: updated.status,
        utr: updated.utr,
        net: Number(updated.net),
        earningsMarkedPaid: payout.items.length,
      },
      ipAddress: actor.ipAddress,
      requestId: actor.requestId,
    });

    await this.notifications.emit('payout.paid', {
      instructor: { instructorId: payout.instructorId },
      data: {
        cycleFrom: payout.cycleFrom,
        cycleTo: payout.cycleTo,
        net: Number(updated.net),
        utr: dto.utr,
      },
    });

    this.logger.log(
      `Payout ${payoutId} paid: ${Number(updated.net)} to instructor=${payout.instructorId} utr=${dto.utr}`,
    );
    return updated;
  }

  /**
   * The transfer bounced. The earnings stay on this payout, still `PAYABLE`,
   * so no other batch can take them: they are paid by retrying this one,
   * `FAILED` → `APPROVED`, once the bank details are fixed.
   */
  async fail(payoutId: string, dto: FailPayoutDto, actor: AdminActor) {
    const payout = await this.lookup.requirePayout(payoutId);
    assertTransition(payout.status, 'FAILED');

    const updated = assertStillCurrent(
      await this.repo.updatePayout(payoutId, payout.status, {
        status: 'FAILED',
        failureReason: dto.reason,
      }),
    );

    await this.audit.record({
      adminUserId: actor.adminUserId,
      action: 'payout.failed',
      entityType: 'Payout',
      entityId: payoutId,
      before: { status: payout.status },
      after: { status: updated.status, failureReason: dto.reason },
      reason: dto.reason,
      ipAddress: actor.ipAddress,
      requestId: actor.requestId,
    });

    await this.notifications.emit('payout.failed', {
      instructor: { instructorId: payout.instructorId },
      admin: true,
      data: {
        cycleFrom: payout.cycleFrom,
        cycleTo: payout.cycleTo,
        reason: dto.reason,
      },
    });

    this.logger.warn(`Payout ${payoutId} failed: ${dto.reason}`);
    return updated;
  }
}
