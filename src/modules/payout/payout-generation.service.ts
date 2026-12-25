import { Injectable, Logger } from '@nestjs/common';
import { PayoutEarningRepository } from './payout-earning.repository';
import { PayoutReadRepository } from './payout-read.repository';
import { PayoutRepository } from './payout.repository';
import { PayoutCycleService } from './payout-cycle.service';
import { AuditService } from '../audit/audit.service';
import { SettingsService } from '../settings/settings.service';
import { buildPayoutBatch } from './commission.calculator';
import type { PayoutCycle } from './payout.calculator';
import type { GeneratePayoutsDto } from './dto/payout.dto';
import type { AdminActor } from '../instructor/instructor-actor';

/** What one cycle's generation did, per teacher. */
export interface BatchResult {
  instructorId: string;
  instructorName?: string;
  payoutId?: string;
  sessionCount: number;
  gross: number;
  tds: number;
  net: number;
  /** Why nothing was created, when `payoutId` is absent. */
  skipped?: 'ALREADY_EXISTS' | 'BELOW_MINIMUM' | 'NOTHING_PAYABLE';
}

/** Gathers a cycle's payable earnings into one draft per teacher. */
@Injectable()
export class PayoutGenerationService {
  // Still the context these lines were always logged under.
  private readonly logger = new Logger('PayoutService');

  constructor(
    private readonly repo: PayoutRepository,
    private readonly reads: PayoutReadRepository,
    private readonly earnings: PayoutEarningRepository,
    private readonly cycles: PayoutCycleService,
    private readonly settings: SettingsService,
    private readonly audit: AuditService,
  ) {}

  /**
   * Builds one cycle's drafts. Idempotent per `(instructor, cycle)`: a teacher
   * who already has a batch for the cycle is skipped, not duplicated — the
   * weekly job can be re-run after a partial failure without paying twice.
   *
   * Below-minimum totals are skipped rather than created, so the earnings stay
   * in the pool and roll into the next cycle. That is the intended behaviour of
   * `minimumPayoutAmount`: a bank charge on a ₹40 transfer costs more than
   * waiting a week.
   */
  async generateForCycle(
    dto: GeneratePayoutsDto,
    actor?: AdminActor,
  ): Promise<{ cycle: PayoutCycle; results: BatchResult[]; dryRun: boolean }> {
    const policy = this.settings.get('payout');
    const cycle = this.cycles.resolveCycle(dto);
    const now = new Date();

    const instructorIds = dto.instructorId
      ? [dto.instructorId]
      : await this.earnings.findInstructorsWithPayableEarnings({
          cycleFrom: cycle.from,
          cycleTo: cycle.to,
          now,
        });

    const results: BatchResult[] = [];

    for (const instructorId of instructorIds) {
      const existing = await this.reads.findPayoutForCycle(
        instructorId,
        cycle.from,
        cycle.to,
      );
      if (existing) {
        results.push({
          instructorId,
          payoutId: existing.id,
          sessionCount: 0,
          gross: 0,
          tds: 0,
          net: Number(existing.net),
          skipped: 'ALREADY_EXISTS',
        });
        continue;
      }

      const earnings = await this.earnings.findPayableEarnings({
        cycleFrom: cycle.from,
        cycleTo: cycle.to,
        instructorId,
        now,
      });

      if (earnings.length === 0) {
        results.push({
          instructorId,
          sessionCount: 0,
          gross: 0,
          tds: 0,
          net: 0,
          skipped: 'NOTHING_PAYABLE',
        });
        continue;
      }

      const batch = buildPayoutBatch(
        earnings.map((e) => ({
          id: e.id,
          netAmount: Number(e.netAmount),
          deductions: Number(e.deductions),
        })),
        policy,
      );

      if (!batch.meetsMinimum) {
        results.push({
          instructorId,
          sessionCount: earnings.length,
          gross: batch.gross,
          tds: batch.tds,
          net: batch.net,
          skipped: 'BELOW_MINIMUM',
        });
        continue;
      }

      if (dto.dryRun) {
        results.push({
          instructorId,
          sessionCount: earnings.length,
          gross: batch.gross,
          tds: batch.tds,
          net: batch.net,
        });
        continue;
      }

      const payout = await this.repo.createBatch({
        instructorId,
        cycleFrom: cycle.from,
        cycleTo: cycle.to,
        gross: batch.gross,
        tds: batch.tds,
        deductions: batch.deductions,
        net: batch.net,
        items: earnings.map((e) => ({
          earningId: e.id,
          amount: Number(e.netAmount),
        })),
      });

      results.push({
        instructorId,
        payoutId: payout.id,
        sessionCount: earnings.length,
        gross: batch.gross,
        tds: batch.tds,
        net: batch.net,
      });

      if (actor) {
        await this.audit.record({
          adminUserId: actor.adminUserId,
          action: 'payout.generated',
          entityType: 'Payout',
          entityId: payout.id,
          after: {
            instructorId,
            gross: batch.gross,
            tds: batch.tds,
            net: batch.net,
            sessionCount: earnings.length,
          },
          ipAddress: actor.ipAddress,
          requestId: actor.requestId,
        });
      }
    }

    const created = results.filter((r) => r.payoutId && !r.skipped).length;
    this.logger.log(
      `Payout cycle ${cycle.from.toISOString().slice(0, 10)}..${cycle.to
        .toISOString()
        .slice(0, 10)}: ${created} batch(es) from ${instructorIds.length} teacher(s)` +
        (dto.dryRun ? ' [dry run]' : ''),
    );

    return { cycle, results, dryRun: Boolean(dto.dryRun) };
  }
}
