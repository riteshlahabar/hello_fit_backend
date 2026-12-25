import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { SettingsService } from '../settings/settings.service';
import {
  NEUTRAL_TRUST_SCORE,
  clampTrustScore,
  needsLowRatingAlert,
  trustBandFor,
  trustDeltaFor,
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

  /** Moves the customer's trust score and records why (spec 4.6). */
  async applyTrustEvent(
    customerId: string,
    reviewId: string,
    rating: number,
  ) {
    const delta = trustDeltaFor(rating);

    await this.prisma.$transaction(async (tx) => {
      const profile = await tx.customerProfile.findUniqueOrThrow({
        where: { id: customerId },
        select: { trustScore: true },
      });

      const current = Number(profile.trustScore);
      // A customer with no history starts neutral, not at zero.
      const base = current === 0 ? NEUTRAL_TRUST_SCORE : current;
      const next = clampTrustScore(base + delta);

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
