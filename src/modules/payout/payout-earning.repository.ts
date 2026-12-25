import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import type { Prisma } from '../../generated/prisma/client';
import type { EarningStatus } from '../../generated/prisma/enums';

/** Prisma queries for the earnings a payout is built from. No rules here. */
@Injectable()
export class PayoutEarningRepository {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Earnings eligible for a cycle: payable, not withheld, not already in a
   * batch, and belonging to a session inside the cycle dates.
   *
   * `payoutItem: null` is the load-bearing filter. `PayoutItem.earningId` is
   * unique so a double-add would throw, but throwing mid-batch after other rows
   * were written is a worse failure than never selecting it.
   */
  findPayableEarnings(input: {
    cycleFrom: Date;
    cycleTo: Date;
    instructorId?: string;
    now: Date;
  }) {
    return this.prisma.earning.findMany({
      where: {
        status: 'PAYABLE',
        payoutItem: null,
        ...(input.instructorId && { instructorId: input.instructorId }),
        // Belt and braces: the PENDING -> PAYABLE cron already respects the
        // dispute window, but a hand-edited row must not slip through.
        OR: [{ payableFrom: null }, { payableFrom: { lte: input.now } }],
        session: {
          sessionDate: { gte: input.cycleFrom, lte: input.cycleTo },
          deletedAt: null,
        },
      },
      orderBy: [{ instructorId: 'asc' }, { createdAt: 'asc' }],
      include: {
        session: {
          select: {
            id: true,
            sessionDate: true,
            service: { select: { name: true } },
          },
        },
      },
    });
  }

  findEarningById(id: string) {
    return this.prisma.earning.findFirst({
      where: { id },
      include: {
        payoutItem: { select: { payoutId: true } },
        instructor: { select: { id: true, name: true } },
      },
    });
  }

  async listEarnings(filter: {
    instructorId?: string;
    status?: EarningStatus;
    from?: Date;
    to?: Date;
    skip: number;
    take: number;
  }) {
    const where: Prisma.EarningWhereInput = {
      ...(filter.instructorId && { instructorId: filter.instructorId }),
      ...(filter.status && { status: filter.status }),
      ...((filter.from || filter.to) && {
        session: {
          sessionDate: {
            ...(filter.from && { gte: filter.from }),
            ...(filter.to && { lte: filter.to }),
          },
        },
      }),
    };

    const [rows, total] = await this.prisma.$transaction([
      this.prisma.earning.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: filter.skip,
        take: filter.take,
        include: {
          instructor: { select: { id: true, name: true } },
          session: {
            select: {
              id: true,
              sequence: true,
              sessionDate: true,
              booking: { select: { code: true } },
              service: { select: { name: true } },
            },
          },
          // PDF 6.8 asks for "supported payout status information", so the
          // batch's own status rides along — an earning's id alone does not
          // say whether the money has actually moved.
          payoutItem: {
            select: {
              payoutId: true,
              payout: {
                select: {
                  id: true,
                  status: true,
                  cycleFrom: true,
                  cycleTo: true,
                  utr: true,
                },
              },
            },
          },
        },
      }),
      this.prisma.earning.count({ where }),
    ]);

    return { rows, total };
  }

  setEarningStatus(id: string, status: EarningStatus, withheldReason?: string | null) {
    return this.prisma.earning.update({
      where: { id },
      data: {
        status,
        ...(withheldReason !== undefined && { withheldReason }),
      },
    });
  }

  /** Teachers with payable earnings in the cycle — the batch job's work list. */
  async findInstructorsWithPayableEarnings(input: {
    cycleFrom: Date;
    cycleTo: Date;
    now: Date;
  }) {
    const rows = await this.prisma.earning.groupBy({
      by: ['instructorId'],
      where: {
        status: 'PAYABLE',
        payoutItem: null,
        OR: [{ payableFrom: null }, { payableFrom: { lte: input.now } }],
        session: {
          sessionDate: { gte: input.cycleFrom, lte: input.cycleTo },
          deletedAt: null,
        },
      },
    });
    return rows.map((r) => r.instructorId);
  }
}
