import { ConflictException, Injectable } from '@nestjs/common';
import { PayoutEarningRepository } from './payout-earning.repository';
import { PayoutReadRepository } from './payout-read.repository';
import { PayoutRepository } from './payout.repository';
import { SettingsService } from '../settings/settings.service';
import { ErrorCode } from '../../common/errors/error-codes';
import { buildPayoutBatch } from './commission.calculator';
import type { PayoutRun } from './payout.calculator';

/** What one run did for one teacher. */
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

export interface DraftRequest {
  instructorId: string;
  run: PayoutRun;
  now: Date;
  dryRun: boolean;
}

const NOTHING = { sessionCount: 0, gross: 0, tds: 0, net: 0 };

/** Tries per teacher before giving up: each lost one means another run wrote. */
const MAX_TRIES = 3;

/** One teacher's draft for one run, or the reason there is none. */
@Injectable()
export class PayoutDraftService {
  constructor(
    private readonly repo: PayoutRepository,
    private readonly reads: PayoutReadRepository,
    private readonly earnings: PayoutEarningRepository,
    private readonly settings: SettingsService,
  ) {}

  /**
   * Two runs can reach the same teacher together. The database lets only one of
   * them have an earning, or the cycle; the other looks again and reports what
   * it then finds, instead of failing the teachers still to come.
   */
  async draftFor(request: DraftRequest): Promise<BatchResult> {
    for (let attempt = 1; attempt <= MAX_TRIES; attempt += 1) {
      const result = await this.tryDraft(request);
      if (result) return result;
    }
    throw new ConflictException({
      code: ErrorCode.DUPLICATE_RESOURCE,
      message: 'Another payout run is in progress. Try again in a moment.',
    });
  }

  /** Null when another run took the cycle or an earning first. */
  private async tryDraft(request: DraftRequest): Promise<BatchResult | null> {
    const { instructorId, run, now, dryRun } = request;
    const { cycle } = run;

    // One payout per teacher and cycle. Whatever this one does not hold is
    // left for the next cycle's run, which looks back at every older session.
    const existing = await this.reads.findPayoutForCycle(
      instructorId,
      cycle.from,
      cycle.to,
    );
    if (existing) {
      return {
        ...NOTHING,
        instructorId,
        payoutId: existing.id,
        net: Number(existing.net),
        skipped: 'ALREADY_EXISTS',
      };
    }

    const earnings = await this.earnings.findPayableEarnings({
      sessionsFrom: run.sessionsFrom,
      sessionsTo: cycle.to,
      instructorId,
      now,
    });
    if (earnings.length === 0) {
      return { ...NOTHING, instructorId, skipped: 'NOTHING_PAYABLE' };
    }

    const batch = buildPayoutBatch(
      earnings.map((e) => ({
        id: e.id,
        netAmount: Number(e.netAmount),
        deductions: Number(e.deductions),
      })),
      this.settings.get('payout'),
    );
    const result: BatchResult = {
      instructorId,
      sessionCount: earnings.length,
      gross: batch.gross,
      tds: batch.tds,
      net: batch.net,
    };

    if (!batch.meetsMinimum) return { ...result, skipped: 'BELOW_MINIMUM' };
    if (dryRun) return result;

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
    return payout && { ...result, payoutId: payout.id };
  }
}
