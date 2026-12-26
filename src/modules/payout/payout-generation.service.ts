import { Injectable, Logger } from '@nestjs/common';
import { PayoutCycleService } from './payout-cycle.service';
import { PayoutDraftService, type BatchResult } from './payout-draft.service';
import { PayoutEarningRepository } from './payout-earning.repository';
import { AuditService } from '../audit/audit.service';
import type { PayoutCycle } from './payout.calculator';
import type { GeneratePayoutsDto } from './dto/payout.dto';
import type { AdminActor } from '../instructor/instructor-actor';

/** Gathers payable earnings into one draft per teacher. */
@Injectable()
export class PayoutGenerationService {
  // Still the context these lines were always logged under.
  private readonly logger = new Logger('PayoutService');

  constructor(
    private readonly earnings: PayoutEarningRepository,
    private readonly cycles: PayoutCycleService,
    private readonly drafts: PayoutDraftService,
    private readonly audit: AuditService,
  ) {}

  /**
   * Builds one cycle's drafts. Idempotent per `(instructor, cycle)`: a teacher
   * who already has a batch for the cycle is skipped, not duplicated — the
   * weekly job can be re-run after a partial failure without paying twice.
   *
   * With no dates given, every payable earning up to the cycle's last day is
   * paid, however old: a weekend session is still inside its dispute window
   * when its own week is paid, so the week after has to pick it up. With dates,
   * only the sessions between them.
   *
   * Below-minimum totals are skipped rather than created, so the earnings stay
   * in the pool and add up until a later run finds enough. That is the intended
   * behaviour of `minimumPayoutAmount`: a bank charge on a ₹40 transfer costs
   * more than waiting a week.
   */
  async generateForCycle(
    dto: GeneratePayoutsDto,
    actor?: AdminActor,
  ): Promise<{ cycle: PayoutCycle; results: BatchResult[]; dryRun: boolean }> {
    const run = this.cycles.resolveRun(dto);
    const { cycle } = run;
    const now = new Date();
    const dryRun = Boolean(dto.dryRun);

    const instructorIds = dto.instructorId
      ? [dto.instructorId]
      : await this.earnings.findInstructorsWithPayableEarnings({
          sessionsFrom: run.sessionsFrom,
          sessionsTo: cycle.to,
          now,
        });

    const results: BatchResult[] = [];

    for (const instructorId of instructorIds) {
      const result = await this.drafts.draftFor({ instructorId, run, now, dryRun });
      results.push(result);

      if (actor && result.payoutId && !result.skipped) {
        await this.auditDraft(result, result.payoutId, actor);
      }
    }

    const created = results.filter((r) => r.payoutId && !r.skipped).length;
    this.logger.log(
      `Payout cycle ${cycle.from.toISOString().slice(0, 10)}..${cycle.to
        .toISOString()
        .slice(0, 10)}: ${created} batch(es) from ${instructorIds.length} teacher(s)` +
        (dryRun ? ' [dry run]' : ''),
    );

    return { cycle, results, dryRun };
  }

  private auditDraft(result: BatchResult, payoutId: string, actor: AdminActor) {
    const { instructorId, gross, tds, net, sessionCount } = result;

    return this.audit.record({
      adminUserId: actor.adminUserId,
      action: 'payout.generated',
      entityType: 'Payout',
      entityId: payoutId,
      after: { instructorId, gross, tds, net, sessionCount },
      ipAddress: actor.ipAddress,
      requestId: actor.requestId,
    });
  }
}
