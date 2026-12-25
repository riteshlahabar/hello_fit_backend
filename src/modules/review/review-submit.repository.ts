import { Injectable } from '@nestjs/common';
import type { Prisma } from '../../generated/prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import type { SubmitReviewDto } from './dto/review.dto';

/** The queries behind submitting a review. */
@Injectable()
export class ReviewSubmitRepository {
  constructor(private readonly prisma: PrismaService) {}

  async findSession(sessionId: string) {
    return this.prisma.bookingSession.findFirst({
      where: { id: sessionId, deletedAt: null },
      select: {
        id: true,
        bookingId: true,
        status: true,
        completedAt: true,
        instructorId: true,
        booking: { select: { customerId: true } },
      },
    });
  }

  async findExisting(sessionId: string, authorType: 'CUSTOMER' | 'INSTRUCTOR') {
    return this.prisma.review.findUnique({
      where: { sessionId_authorType: { sessionId, authorType } },
      select: { id: true },
    });
  }

  async findCriteria(
    direction: 'CUSTOMER_TO_INSTRUCTOR' | 'INSTRUCTOR_TO_CUSTOMER',
  ) {
    return this.prisma.reviewCriteria.findMany({
      where: { direction, isActive: true, deletedAt: null },
      select: { id: true, slug: true, isMandatory: true },
    });
  }

  /** The review and its criteria scores, in one transaction. */
  async create(
    data: Prisma.ReviewUncheckedCreateInput,
    scores: NonNullable<SubmitReviewDto['criteria']>,
    criteria: Array<{ id: string; slug: string }>,
  ) {
    return this.prisma.$transaction(async (tx) => {
      const created = await tx.review.create({ data });

      for (const entry of scores) {
        const match = criteria.find((c) => c.slug === entry.slug);
        if (!match) continue;

        await tx.reviewCriteriaScore.create({
          data: {
            reviewId: created.id,
            criteriaId: match.id,
            score: entry.score,
          },
        });
      }

      return created;
    });
  }
}
