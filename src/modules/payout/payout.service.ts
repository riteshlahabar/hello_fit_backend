import { Injectable } from '@nestjs/common';
import { EarningHoldService } from './earning-hold.service';
import { OwnPayoutService } from './own-payout.service';
import { PayoutApprovalService } from './payout-approval.service';
import { PayoutGenerationService } from './payout-generation.service';
import { PayoutQueryService } from './payout-query.service';
import { PayoutSettlementService } from './payout-settlement.service';
import { PayoutTransferService } from './payout-transfer.service';
import type {
  FailPayoutDto,
  GeneratePayoutsDto,
  ListEarningsQueryDto,
  ListPayoutsQueryDto,
  MarkPayoutPaidDto,
  WithholdEarningDto,
} from './dto/payout.dto';
import type { AdminActor } from '../instructor/instructor-actor';

export type { BatchResult } from './payout-draft.service';

/**
 * Payout batches (spec 3.7) — the last piece of Phase 3.
 *
 * The money path is: a completed session writes an `Earning` as `PENDING`; the
 * review-window cron flips it to `PAYABLE` once the dispute window closes; this
 * module gathers each teacher's unpaid `PAYABLE` earnings up to the end of the
 * week into a `Payout`, applies TDS, and waits for finance to approve before
 * anything is transferred.
 *
 * Two invariants everything here protects:
 *
 * 1. **An earning is paid once.** It can be in at most one `PayoutItem`
 *    (unique column), is only selected when it has none, and only becomes
 *    `PAID` when the payout it sits in does.
 * 2. **Nothing moves without a human.** `DRAFT` → `APPROVED` is a separate,
 *    permissioned action from generation, and the transfer is a third.
 *
 * No rules here: each call goes to the one service that owns it.
 */
@Injectable()
export class PayoutService {
  constructor(
    private readonly generation: PayoutGenerationService,
    private readonly queries: PayoutQueryService,
    private readonly approvals: PayoutApprovalService,
    private readonly transfers: PayoutTransferService,
    private readonly settlements: PayoutSettlementService,
    private readonly holds: EarningHoldService,
    private readonly own: OwnPayoutService,
  ) {}

  generateForCycle(dto: GeneratePayoutsDto, actor?: AdminActor) {
    return this.generation.generateForCycle(dto, actor);
  }

  listPayouts(query: ListPayoutsQueryDto) {
    return this.queries.listPayouts(query);
  }

  getPayout(payoutId: string) {
    return this.queries.getPayout(payoutId);
  }

  listEarnings(query: ListEarningsQueryDto) {
    return this.queries.listEarnings(query);
  }

  approve(payoutId: string, remark: string | undefined, actor: AdminActor) {
    return this.approvals.approve(payoutId, remark, actor);
  }

  initiate(payoutId: string, actor: AdminActor) {
    return this.transfers.initiate(payoutId, actor);
  }

  markPaid(payoutId: string, dto: MarkPayoutPaidDto, actor: AdminActor) {
    return this.settlements.markPaid(payoutId, dto, actor);
  }

  fail(payoutId: string, dto: FailPayoutDto, actor: AdminActor) {
    return this.settlements.fail(payoutId, dto, actor);
  }

  deleteDraft(payoutId: string, actor: AdminActor) {
    return this.approvals.deleteDraft(payoutId, actor);
  }

  withholdEarning(earningId: string, dto: WithholdEarningDto, actor: AdminActor) {
    return this.holds.withholdEarning(earningId, dto, actor);
  }

  releaseEarning(earningId: string, actor: AdminActor) {
    return this.holds.releaseEarning(earningId, actor);
  }

  listOwnPayouts(userId: string, page: number, limit: number) {
    return this.own.listOwnPayouts(userId, page, limit);
  }

  getOwnPayout(userId: string, payoutId: string) {
    return this.own.getOwnPayout(userId, payoutId);
  }
}
