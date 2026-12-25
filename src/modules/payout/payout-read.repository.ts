import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import type { Prisma } from '../../generated/prisma/client';
import type { PayoutStatus } from '../../generated/prisma/enums';

/** Prisma reads for payouts, and for who a payout belongs to. No rules here. */
@Injectable()
export class PayoutReadRepository {
  constructor(private readonly prisma: PrismaService) {}

  findPayoutById(id: string) {
    return this.prisma.payout.findFirst({
      where: { id },
      include: {
        instructor: {
          select: { id: true, name: true, user: { select: { mobile: true } } },
        },
        approvedBy: { select: { id: true, name: true, email: true } },
        items: {
          include: {
            earning: {
              include: {
                session: {
                  select: {
                    id: true,
                    sequence: true,
                    sessionDate: true,
                    booking: { select: { code: true } },
                    service: { select: { name: true } },
                  },
                },
              },
            },
          },
        },
      },
    });
  }

  findPayoutForInstructor(instructorId: string, payoutId: string) {
    return this.prisma.payout.findFirst({
      where: { id: payoutId, instructorId },
      include: {
        items: {
          include: {
            earning: {
              include: {
                session: {
                  select: {
                    id: true,
                    sequence: true,
                    sessionDate: true,
                    booking: { select: { code: true } },
                    service: { select: { name: true } },
                  },
                },
              },
            },
          },
        },
      },
    });
  }

  /** Used to make batch generation idempotent for a cycle. */
  findPayoutForCycle(instructorId: string, cycleFrom: Date, cycleTo: Date) {
    return this.prisma.payout.findFirst({
      where: { instructorId, cycleFrom, cycleTo },
      select: { id: true, status: true, net: true },
    });
  }

  async listPayouts(filter: {
    instructorId?: string;
    status?: PayoutStatus;
    cycleFrom?: Date;
    skip: number;
    take: number;
  }) {
    const where: Prisma.PayoutWhereInput = {
      ...(filter.instructorId && { instructorId: filter.instructorId }),
      ...(filter.status && { status: filter.status }),
      ...(filter.cycleFrom && { cycleFrom: filter.cycleFrom }),
    };

    const [rows, total, totals] = await this.prisma.$transaction([
      this.prisma.payout.findMany({
        where,
        orderBy: [{ cycleTo: 'desc' }, { createdAt: 'desc' }],
        skip: filter.skip,
        take: filter.take,
        include: {
          instructor: { select: { id: true, name: true } },
          _count: { select: { items: true } },
        },
      }),
      this.prisma.payout.count({ where }),
      // Finance reads the page total far more often than any single row.
      this.prisma.payout.aggregate({
        where,
        _sum: { gross: true, tds: true, net: true },
      }),
    ]);

    return { rows, total, totals: totals._sum };
  }

  listPayoutsForInstructor(instructorId: string, skip: number, take: number) {
    return this.prisma.$transaction([
      this.prisma.payout.findMany({
        where: { instructorId },
        orderBy: { cycleTo: 'desc' },
        skip,
        take,
        select: {
          id: true,
          cycleFrom: true,
          cycleTo: true,
          gross: true,
          tds: true,
          deductions: true,
          net: true,
          status: true,
          utr: true,
          paidAt: true,
          _count: { select: { items: true } },
        },
      }),
      this.prisma.payout.count({ where: { instructorId } }),
    ]);
  }

  findInstructorProfileByUserId(userId: string) {
    return this.prisma.instructorProfile.findFirst({
      where: { userId, deletedAt: null },
      select: { id: true },
    });
  }

  /** Bank details for the transfer. Decrypted by the caller, not here. */
  findBeneficiary(instructorId: string) {
    return this.prisma.document.findFirst({
      where: {
        ownerType: 'INSTRUCTOR',
        ownerId: instructorId,
        docType: 'BANK_DETAILS',
        verifyStatus: 'VERIFIED',
        deletedAt: null,
      },
      select: { id: true, number: true },
    });
  }
}
