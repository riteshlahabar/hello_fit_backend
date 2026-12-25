import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import type { Prisma } from '../../generated/prisma/client';
import { computeAggregate } from './review.calculator';

type Tx = Prisma.TransactionClient;

/** The rating averages kept for each reviewed person. */
@Injectable()
export class ReviewAggregateService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Recomputes from the published set. Full recompute, not incremental:
   * hiding a review must remove its contribution exactly.
   */
  async recomputeAggregate(
    subjectType: 'INSTRUCTOR' | 'CUSTOMER',
    subjectId: string,
    tx?: Tx,
  ) {
    const db = tx ?? this.prisma;

    const reviews = await db.review.findMany({
      where: { subjectType, subjectId, state: 'PUBLISHED', deletedAt: null },
      select: {
        overallRating: true,
        criteriaScores: {
          select: { score: true, criteria: { select: { slug: true } } },
        },
      },
    });

    const aggregate = computeAggregate(
      reviews.map((review) => ({
        overallRating: review.overallRating,
        criteriaScores: review.criteriaScores.map((score) => ({
          slug: score.criteria.slug,
          score: score.score,
        })),
      })),
    );

    await db.ratingAggregate.upsert({
      where: { subjectType_subjectId: { subjectType, subjectId } },
      create: {
        subjectType,
        subjectId,
        ratingAvg: aggregate.ratingAvg,
        ratingCount: aggregate.ratingCount,
        criteriaAverages: aggregate.criteriaAverages,
        distribution: aggregate.distribution,
        lastRecalcAt: new Date(),
      },
      update: {
        ratingAvg: aggregate.ratingAvg,
        ratingCount: aggregate.ratingCount,
        criteriaAverages: aggregate.criteriaAverages,
        distribution: aggregate.distribution,
        lastRecalcAt: new Date(),
      },
    });

    // The instructor row carries its own copy because the matching engine and
    // the teacher list read it on every request.
    if (subjectType === 'INSTRUCTOR') {
      await db.instructorProfile.update({
        where: { id: subjectId },
        data: {
          ratingAvg: aggregate.ratingAvg,
          ratingCount: aggregate.ratingCount,
        },
      });
    }

    return aggregate;
  }
}
