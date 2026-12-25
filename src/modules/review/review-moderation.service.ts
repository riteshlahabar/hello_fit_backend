import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { ErrorCode } from '../../common/errors/error-codes';
import { ReviewAggregateService } from './review-aggregate.service';
import { OFF_HOME_PAGE } from './review-home.rules';
import { ReviewPublishService } from './review-publish.service';

/** The admin decisions on a review: approve and hide. */
@Injectable()
export class ReviewModerationService {
  // Still the context these lines were always logged under.
  private readonly logger = new Logger('ReviewService');

  constructor(
    private readonly prisma: PrismaService,
    private readonly publishing: ReviewPublishService,
    private readonly aggregates: ReviewAggregateService,
  ) {}

  /**
   * Approve a flagged review: it publishes if the blind rule allows. One that
   * was reported while published simply stays so — publishing it again would
   * move its date and count its trust points twice.
   */
  async approve(adminUserId: string, reviewId: string, note?: string) {
    const review = await this.requireReview(reviewId);
    const isLive = review.state === 'PUBLISHED';

    await this.prisma.$transaction(async (tx) => {
      await tx.review.update({
        where: { id: reviewId },
        data: { ...(isLive ? {} : { state: 'SUBMITTED' }), flagReason: null },
      });

      await tx.reviewReport.updateMany({
        where: { reviewId, state: 'OPEN' },
        data: {
          state: 'REJECTED',
          decidedById: adminUserId,
          decidedAt: new Date(),
          decisionNote: note ?? 'Review approved',
        },
      });
    });

    const result = isLive
      ? { published: true }
      : await this.publishing.tryPublish(review.sessionId);

    return { id: reviewId, approved: true, published: result.published };
  }

  /** Hide a review. Reason is mandatory and it leaves the aggregates. */
  async hide(adminUserId: string, reviewId: string, reason: string) {
    const review = await this.requireReview(reviewId);

    await this.prisma.$transaction(async (tx) => {
      await tx.review.update({
        where: { id: reviewId },
        data: {
          state: 'HIDDEN',
          hiddenReason: reason,
          hiddenById: adminUserId,
          ...OFF_HOME_PAGE,
        },
      });

      await tx.reviewReport.updateMany({
        where: { reviewId, state: 'OPEN' },
        data: {
          state: 'UPHELD',
          decidedById: adminUserId,
          decidedAt: new Date(),
          decisionNote: reason,
        },
      });
    });

    await this.aggregates.recomputeAggregate(
      review.subjectType,
      review.subjectId,
    );

    this.logger.warn(`Review ${reviewId} hidden by ${adminUserId}: ${reason}`);

    return { id: reviewId, state: 'HIDDEN' as const };
  }

  private async requireReview(reviewId: string) {
    const review = await this.prisma.review.findFirst({
      where: { id: reviewId, deletedAt: null },
      select: {
        id: true,
        sessionId: true,
        subjectType: true,
        subjectId: true,
        state: true,
      },
    });

    if (!review) {
      throw new NotFoundException({
        code: ErrorCode.NOT_FOUND,
        message: 'Review not found',
      });
    }

    return review;
  }
}
