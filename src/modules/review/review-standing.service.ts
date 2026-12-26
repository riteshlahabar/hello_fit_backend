import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { SettingsService } from '../settings/settings.service';
import {
  needsLowRatingAlert,
  trustBandFor,
  trustMoveFor,
} from './review.calculator';

/** What a published review does to a person: customer trust, trainer alert. */
@Injectable()
export class ReviewStandingService {
  // Still the context these lines were always logged under.
  private readonly logger = new Logger('ReviewService');

  constructor(
    private readonly prisma: PrismaService,
    private readonly settings: SettingsService,
  ) {}

  /**
   * Moves the customer's trust score and records why (spec 4.6). The events
   * already recorded say what this review has moved, so publishing it again
   * does not count it twice.
   */
  async applyTrustEvent(
    customerId: string,
    reviewId: string,
    rating: number,
  ) {
    await this.prisma.$transaction(async (tx) => {
      // Adds nothing, but holds the customer's row until this commits: two
      // publishes at once take turns, and the second sees the first's event.
      const profile = await tx.customerProfile.update({
        where: { id: customerId },
        data: { trustScore: { increment: 0 } },
        select: { trustScore: true },
      });

      const events = await tx.trustEvent.count({ where: { customerId } });
      const own = await tx.trustEvent.aggregate({
        where: { customerId, sourceReviewId: reviewId },
        _count: true,
        _sum: { delta: true },
      });

      const move = trustMoveFor({
        score: Number(profile.trustScore),
        hasHistory: events > 0,
        alreadyMoved: own._count > 0 ? Number(own._sum.delta) : null,
        rating,
      });
      if (!move) return;

      const { delta, next } = move;

      const reviewCount = await tx.review.count({
        where: {
          subjectType: 'CUSTOMER',
          subjectId: customerId,
          state: 'PUBLISHED',
          deletedAt: null,
        },
      });

      const band = trustBandFor(next, reviewCount);

      await tx.customerProfile.update({
        where: { id: customerId },
        data: { trustScore: next, trustBand: band },
      });

      await tx.trustEvent.create({
        data: {
          customerId,
          sourceReviewId: reviewId,
          delta,
          reason: `Teacher review: ${rating} star${rating === 1 ? '' : 's'}`,
          resultingScore: next,
          resultingBand: band,
        },
      });
    });
  }

  /** Two sub-threshold ratings in 30 days raises an ops alert (spec 4.6). */
  async checkLowRatingAlert(instructorId: string) {
    const policy = this.settings.get('review');

    const recent = await this.prisma.review.findMany({
      where: {
        subjectType: 'INSTRUCTOR',
        subjectId: instructorId,
        state: 'PUBLISHED',
        deletedAt: null,
        publishedAt: {
          gte: new Date(Date.now() - policy.lowRatingWindowDays * 86_400_000),
        },
      },
      select: { overallRating: true, publishedAt: true },
    });

    const alert = needsLowRatingAlert(
      recent.map((r) => ({
        rating: r.overallRating,
        at: r.publishedAt ?? new Date(),
      })),
      new Date(),
      policy,
    );

    if (alert) {
      // The notification module will turn this into an ops alert and the
      // counselling workflow; the warning is the hook for it.
      this.logger.warn(
        `LOW_RATING_ALERT instructor=${instructorId}: two ratings below ${policy.lowRatingThreshold} within ${policy.lowRatingWindowDays} days`,
      );
    }
  }
}
