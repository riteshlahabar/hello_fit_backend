import { Injectable } from '@nestjs/common';
import { isUniqueViolation } from '../../common/errors/unique-violation';
import { PrismaService } from '../../prisma/prisma.service';
import type { Prisma } from '../../generated/prisma/client';
import type { PayoutStatus } from '../../generated/prisma/enums';

/**
 * Prisma writes for payouts. No rules here.
 *
 * The one thing worth reading carefully is `createBatch`: a payout and the
 * earnings it contains must change together or not at all, and an earning must
 * never end up in two batches. Both are enforced inside the transaction rather
 * than hoped for.
 *
 * Every later change names the status it was decided on (`from`) and answers
 * null when the payout has left it meanwhile. Two people acting together would
 * otherwise overwrite each other, and a payout marked failed over a paid one
 * could be retried and paid again.
 */
@Injectable()
export class PayoutRepository {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Creates one teacher's batch: the payout, its items, and the earnings moved
   * out of `PAYABLE` — all in one transaction.
   *
   * Earnings stay `PAYABLE` until the money actually leaves (`markPaid` sets
   * `PAID`). Flipping them here would make a `FAILED` payout look settled.
   *
   * Null when another run took the cycle or one of the earnings first: both are
   * unique in the database, and nothing of this batch is kept.
   */
  async createBatch(input: {
    instructorId: string;
    cycleFrom: Date;
    cycleTo: Date;
    gross: number;
    tds: number;
    deductions: number;
    net: number;
    items: Array<{ earningId: string; amount: number }>;
  }) {
    try {
      return await this.writeBatch(input);
    } catch (error) {
      if (isUniqueViolation(error)) return null;
      throw error;
    }
  }

  private writeBatch(input: Parameters<PayoutRepository['createBatch']>[0]) {
    return this.prisma.$transaction(async (tx) => {
      const payout = await tx.payout.create({
        data: {
          instructorId: input.instructorId,
          cycleFrom: input.cycleFrom,
          cycleTo: input.cycleTo,
          gross: input.gross,
          tds: input.tds,
          deductions: input.deductions,
          net: input.net,
          status: 'DRAFT',
        },
      });

      await tx.payoutItem.createMany({
        data: input.items.map((item) => ({
          payoutId: payout.id,
          earningId: item.earningId,
          amount: item.amount,
        })),
      });

      // `include` through a nested create does not always infer, so the items
      // are read back inside the same transaction.
      const items = await tx.payoutItem.findMany({
        where: { payoutId: payout.id },
      });

      return { ...payout, items };
    });
  }

  async updatePayout(
    id: string,
    from: PayoutStatus,
    data: Prisma.PayoutUncheckedUpdateManyInput,
  ) {
    const [updated] = await this.prisma.payout.updateManyAndReturn({
      where: { id, status: from },
      data,
    });
    return updated ?? null;
  }

  /**
   * Settles a payout: status to `PAID` and every earning inside it to `PAID`,
   * atomically. These two must agree — an earning left `PAYABLE` under a paid
   * payout would be picked up by the next batch and paid twice.
   */
  markPaid(input: {
    payoutId: string;
    from: PayoutStatus;
    utr: string;
    paidAt: Date;
  }) {
    return this.prisma.$transaction(async (tx) => {
      const [paid] = await tx.payout.updateManyAndReturn({
        where: { id: input.payoutId, status: input.from },
        data: { status: 'PAID', utr: input.utr, paidAt: input.paidAt },
      });
      if (!paid) return null;

      const items = await tx.payoutItem.findMany({
        where: { payoutId: input.payoutId },
        select: { earningId: true },
      });

      await tx.earning.updateMany({
        where: { id: { in: items.map((i) => i.earningId) } },
        data: { status: 'PAID' },
      });

      return paid;
    });
  }

  /**
   * Deletes a draft and releases its earnings back to the pool. `PayoutItem`
   * cascades on payout delete, so the earnings become selectable again simply
   * by the items going away — they were never moved out of `PAYABLE`.
   */
  async deleteDraft(payoutId: string): Promise<boolean> {
    const { count } = await this.prisma.payout.deleteMany({
      where: { id: payoutId, status: 'DRAFT' },
    });
    return count > 0;
  }
}
