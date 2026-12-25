import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { SettingsService } from '../settings/settings.service';
import { ReviewAggregateService } from './review-aggregate.service';
import { ReviewStandingService } from './review-standing.service';
import { decidePublishing } from './review.calculator';

/** Publishing what the double-blind rule allows. */
@Injectable()
export class ReviewPublishService {
  // Still the context these lines were always logged under.
  private readonly logger = new Logger('ReviewService');

  constructor(
    private readonly prisma: PrismaService,
    private readonly settings: SettingsService,
    private readonly aggregates: ReviewAggregateService,
    private readonly standing: ReviewStandingService,
  ) {}

  /**
   * Applies the double-blind rule to both reviews on a session and publishes
   * whichever qualify. Called after a submit and from the publishing cron.
   */
  async tryPublish(sessionId: string): Promise<{ published: boolean }> {
    const policy = this.settings.get('review');

    const session = await this.prisma.bookingSession.findFirst({
      where: { id: sessionId },
      select: {
        completedAt: true,
        reviews: {
          where: { deletedAt: null },
          select: {
            id: true,
            authorType: true,
            state: true,
            submittedAt: true,
            subjectType: true,
            subjectId: true,
            overallRating: true,
          },
        },
      },
    });

    if (!session?.completedAt) return { published: false };

    const now = new Date();
    let publishedAny = false;

    for (const review of session.reviews) {
      const counterparty =
        session.reviews.find((r) => r.authorType !== review.authorType) ?? null;

      const decision = decidePublishing(
        {
          own: { state: review.state, submittedAt: review.submittedAt },
          counterparty: counterparty
            ? { state: counterparty.state, submittedAt: counterparty.submittedAt }
            : null,
          sessionCompletedAt: session.completedAt,
          now,
        },
        policy,
      );

      if (!decision.publish) continue;

      await this.prisma.review.update({
        where: { id: review.id },
        data: { state: 'PUBLISHED', publishedAt: now },
      });

      await this.aggregates.recomputeAggregate(
        review.subjectType,
        review.subjectId,
      );

      if (review.subjectType === 'CUSTOMER') {
        await this.standing.applyTrustEvent(
          review.subjectId,
          review.id,
          review.overallRating,
        );
      } else {
        await this.standing.checkLowRatingAlert(review.subjectId);
      }

      publishedAny = true;

      this.logger.log(
        `Review ${review.id} published (${decision.reason})`,
      );
    }

    return { published: publishedAny };
  }
}
