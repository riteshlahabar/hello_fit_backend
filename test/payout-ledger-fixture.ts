import { formatCalendarDate } from '../src/common/dates/calendar';
import type { PayableFilter } from '../src/modules/payout/payout-earning.repository';
import type { PayoutRepository } from '../src/modules/payout/payout.repository';

export interface Row {
  id: string;
  sessionDate: string;
  net: number;
  payableFrom: string;
  payoutId?: string;
}

type Batch = Parameters<PayoutRepository['createBatch']>[0];

export const TEACHER = 'teacher-1';
/**
 * The two tables a payout run touches, in memory, with the database's own two
 * unique rules: one payout per cycle, one payout per earning. For
 * `payout-generation.service.spec.ts`.
 */
export class Ledger {
  payouts: Array<{ id: string; cycle: string; net: number; items: string[] }> = [];

  constructor(readonly rows: Row[]) {}

  findPayableEarnings(input: PayableFilter) {
    const from = input.sessionsFrom && formatCalendarDate(input.sessionsFrom);
    return Promise.resolve(
      this.rows
        .filter(
          (r) =>
            !r.payoutId &&
            new Date(r.payableFrom) <= input.now &&
            (!from || r.sessionDate >= from) &&
            r.sessionDate <= formatCalendarDate(input.sessionsTo),
        )
        .map((r) => ({ id: r.id, netAmount: r.net, deductions: 0 })),
    );
  }

  async findInstructorsWithPayableEarnings(input: PayableFilter) {
    return (await this.findPayableEarnings(input)).length > 0 ? [TEACHER] : [];
  }

  findPayoutForCycle(_id: string, from: Date, to: Date) {
    const found = this.payouts.find((p) => p.cycle === this.key(from, to));
    return Promise.resolve(found ?? null);
  }

  createBatch(input: Batch) {
    const cycle = this.key(input.cycleFrom, input.cycleTo);
    const rows = this.rows.filter((r) => input.items.some((i) => i.earningId === r.id));
    if (this.payouts.some((p) => p.cycle === cycle) || rows.some((r) => r.payoutId)) {
      return Promise.resolve(null);
    }
    const payout = { id: `payout-${cycle}`, cycle, net: input.net, items: rows.map((r) => r.id) };
    this.payouts.push(payout);
    for (const row of rows) row.payoutId = payout.id;
    return Promise.resolve(payout);
  }

  deleteDraft(id: string) {
    this.payouts = this.payouts.filter((p) => p.id !== id);
    for (const row of this.rows) if (row.payoutId === id) row.payoutId = undefined;
  }

  private key = (from: Date, to: Date) =>
    `${formatCalendarDate(from)}..${formatCalendarDate(to)}`;
}
