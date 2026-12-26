import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { SettingsService } from '../settings/settings.service';
import { ErrorCode } from '../../common/errors/error-codes';
import type { SubmitReviewDto } from './dto/review.dto';
import { ReviewAggregateService } from './review-aggregate.service';
import { OFF_HOME_PAGE } from './review-home.rules';
import { autoFlagReasons, canEdit } from './review.calculator';

/** Editing a review the author already submitted. */
@Injectable()
export class ReviewEditService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly settings: SettingsService,
    private readonly aggregates: ReviewAggregateService,
  ) {}

  /** Edits a review inside the 24-hour window. */
  async edit(
    authorType: 'CUSTOMER' | 'INSTRUCTOR',
    authorId: string,
    reviewId: string,
    dto: Partial<SubmitReviewDto>,
  ) {
    const policy = this.settings.get('review');

    const review = await this.prisma.review.findFirst({
      where: { id: reviewId, authorType, authorId, deletedAt: null },
    });

    if (!review) {
      throw new NotFoundException({
        code: ErrorCode.NOT_FOUND,
        message: 'Review not found',
      });
    }

    if (!canEdit(review, new Date(), policy)) {
      throw new BadRequestException({
        code: ErrorCode.VALIDATION_FAILED,
        message: `Reviews can only be edited within ${policy.editLockHours} hours of submitting`,
      });
    }

    const nextRating = dto.overallRating ?? review.overallRating;
    const nextComment = dto.comment ?? review.comment;

    const flags = autoFlagReasons(
      { overallRating: nextRating, comment: nextComment },
      policy,
    );

    const updated = await this.prisma.review.update({
      where: { id: reviewId },
      data: {
        overallRating: nextRating,
        comment: nextComment,
        tags: dto.tags ?? review.tags,
        recommendAgain: dto.recommendAgain ?? review.recommendAgain,
        ...(authorType === 'INSTRUCTOR' && dto.confidentialNote !== undefined
          ? { confidentialNote: dto.confidentialNote }
          : {}),
        state: flags.length > 0 ? 'FLAGGED' : review.state,
        flagReason: flags.length > 0 ? flags.join(', ') : null,
        // The admin approved the old words, not these.
        ...OFF_HOME_PAGE,
      },
    });

    // It was in the average: either its numbers changed, or it was flagged and
    // has to leave until a moderator approves it.
    if (review.state === 'PUBLISHED') {
      await this.aggregates.recomputeAggregate(
        updated.subjectType,
        updated.subjectId,
      );
    }

    return { id: updated.id, state: updated.state, flagReasons: flags };
  }
}
