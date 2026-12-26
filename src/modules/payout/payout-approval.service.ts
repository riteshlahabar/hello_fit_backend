import { ConflictException, Injectable } from '@nestjs/common';
import { PayoutLookupService } from './payout-lookup.service';
import { PayoutRepository } from './payout.repository';
import { AuditService } from '../audit/audit.service';
import { ErrorCode } from '../../common/errors/error-codes';
import { isPayoutEditable } from './payout.calculator';
import { assertStillCurrent, assertTransition } from './payout-transition';
import type { AdminActor } from '../instructor/instructor-actor';

/** What finance decides about a draft: sign it off, or throw it away. */
@Injectable()
export class PayoutApprovalService {
  constructor(
    private readonly repo: PayoutRepository,
    private readonly lookup: PayoutLookupService,
    private readonly audit: AuditService,
  ) {}

  /** Finance signs off. Nothing may be transferred before this. */
  async approve(payoutId: string, remark: string | undefined, actor: AdminActor) {
    const payout = await this.lookup.requirePayout(payoutId);
    assertTransition(payout.status, 'APPROVED');

    const updated = assertStillCurrent(
      await this.repo.updatePayout(payoutId, payout.status, {
        status: 'APPROVED',
        approvedById: actor.adminUserId,
        approvedAt: new Date(),
        // Clear a previous failure so the row does not show a stale reason.
        failureReason: null,
      }),
    );

    await this.audit.record({
      adminUserId: actor.adminUserId,
      action: 'payout.approved',
      entityType: 'Payout',
      entityId: payoutId,
      before: { status: payout.status },
      after: { status: updated.status, net: Number(updated.net) },
      reason: remark,
      ipAddress: actor.ipAddress,
      requestId: actor.requestId,
    });

    return updated;
  }

  /**
   * Discards a draft and returns its earnings to the pool. Only a draft:
   * anything further has finance's signature on it, and deleting that would
   * erase the approval rather than reverse it.
   */
  async deleteDraft(payoutId: string, actor: AdminActor) {
    const payout = await this.lookup.requirePayout(payoutId);

    if (!isPayoutEditable(payout.status)) {
      throw new ConflictException({
        code: ErrorCode.PAYOUT_NOT_EDITABLE,
        message: `A ${payout.status} payout cannot be deleted. Mark it failed instead.`,
      });
    }

    assertStillCurrent(await this.repo.deleteDraft(payoutId));

    await this.audit.record({
      adminUserId: actor.adminUserId,
      action: 'payout.draft_deleted',
      entityType: 'Payout',
      entityId: payoutId,
      before: {
        status: payout.status,
        net: Number(payout.net),
        sessionCount: payout.items.length,
      },
      ipAddress: actor.ipAddress,
      requestId: actor.requestId,
    });

    return { id: payoutId, deleted: true, earningsReleased: payout.items.length };
  }
}
