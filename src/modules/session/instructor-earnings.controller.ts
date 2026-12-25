import { Controller, Get } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import {
  AllowAudience,
  CurrentUser,
  Roles,
} from '../../common/decorators/auth.decorators';
import { InstructorContextService } from '../trainer-app/instructor-context.service';

/** The Earnings tab of the instructor-mode endpoints (spec 6.3). */
@Controller('app/instructor')
@AllowAudience('app')
@Roles('INSTRUCTOR')
export class InstructorEarningsController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly context: InstructorContextService,
  ) {}

  /** Earnings tab: session-wise rows and the running totals. */
  @Get('earnings')
  async earnings(@CurrentUser('id') userId: string) {
    const instructorId = await this.context.require(userId);

    const [rows, totals] = await Promise.all([
      this.prisma.earning.findMany({
        where: { instructorId },
        orderBy: { createdAt: 'desc' },
        take: 100,
        select: {
          id: true,
          sessionValue: true,
          commissionAmount: true,
          deductions: true,
          netAmount: true,
          status: true,
          payableFrom: true,
          createdAt: true,
          session: {
            select: {
              sessionDate: true,
              fromMinute: true,
              service: { select: { name: true } },
            },
          },
        },
      }),
      this.prisma.earning.groupBy({
        by: ['status'],
        where: { instructorId },
        _sum: { netAmount: true },
        _count: { _all: true },
      }),
    ]);

    return {
      data: rows,
      meta: {
        totals: totals.map((t) => ({
          status: t.status,
          count: t._count._all,
          netAmount: t._sum.netAmount,
        })),
      },
    };
  }
}
