import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { SettingsService } from '../settings/settings.service';
import { ErrorCode } from '../../common/errors/error-codes';
import type { SubmitReviewDto } from './dto/review.dto';
import { ReviewPublishService } from './review-publish.service';
import { ReviewSubmitRepository } from './review-submit.repository';
import { autoFlagReasons } from './review.calculator';

/** Submitting a review. */
@Injectable()
export class ReviewSubmitService {
  // Still the context these lines were always logged under.
  private readonly logger = new Logger('ReviewService');

  constructor(
    private readonly settings: SettingsService,
    private readonly repo: ReviewSubmitRepository,
    private readonly publishing: ReviewPublishService,
  ) {}

  /**
   * Submits a review. Stored hidden; publishing is decided afterwards by the
   * double-blind rule, which may also publish the counter-party's held review
   * in the same breath.
   */
  async submit(
    authorType: 'CUSTOMER' | 'INSTRUCTOR',
    authorId: string,
    dto: SubmitReviewDto,
  ) {
    const policy = this.settings.get('review');

    const session = await this.repo.findSession(dto.sessionId);

    if (!session) {
      throw new NotFoundException({
        code: ErrorCode.NOT_FOUND,
        message: 'Session not found',
      });
    }

    if (session.status !== 'COMPLETED') {
      throw new BadRequestException({
        code: ErrorCode.VALIDATION_FAILED,
        message: 'You can only review a completed session',
      });
    }

    // Only the two people who were actually there may review it.
    const isCustomer =
      authorType === 'CUSTOMER' && session.booking.customerId === authorId;
    const isInstructor =
      authorType === 'INSTRUCTOR' && session.instructorId === authorId;

    if (!isCustomer && !isInstructor) {
      throw new ForbiddenException({
        code: ErrorCode.FORBIDDEN,
        message: 'You were not part of this session',
      });
    }

    const completedAt = session.completedAt ?? new Date();
    const windowClosesAt = new Date(
      completedAt.getTime() + policy.windowDays * 86_400_000,
    );

    if (new Date() > windowClosesAt) {
      throw new BadRequestException({
        code: ErrorCode.VALIDATION_FAILED,
        message: `The ${policy.windowDays}-day review window for this session has closed`,
      });
    }

    const existing = await this.repo.findExisting(session.id, authorType);

    if (existing) {
      throw new ConflictException({
        code: ErrorCode.DUPLICATE_RESOURCE,
        message: 'You have already reviewed this session. Edit it instead.',
      });
    }

    const direction =
      authorType === 'CUSTOMER'
        ? ('CUSTOMER_TO_INSTRUCTOR' as const)
        : ('INSTRUCTOR_TO_CUSTOMER' as const);

    const subjectId =
      authorType === 'CUSTOMER'
        ? (session.instructorId as string)
        : session.booking.customerId;

    if (!subjectId) {
      throw new BadRequestException({
        code: ErrorCode.VALIDATION_FAILED,
        message: 'This session has no counterpart to review',
      });
    }

    const criteria = await this.repo.findCriteria(direction);

    const provided = new Map(
      (dto.criteria ?? []).map((entry) => [entry.slug, entry.score]),
    );

    const missing = criteria
      .filter((c) => c.isMandatory && !provided.has(c.slug))
      .map((c) => c.slug);

    if (missing.length > 0) {
      throw new BadRequestException({
        code: ErrorCode.VALIDATION_FAILED,
        message: 'Some required ratings are missing',
        details: { missing },
      });
    }

    const flags = autoFlagReasons(
      { overallRating: dto.overallRating, comment: dto.comment },
      policy,
    );

    const now = new Date();

    const review = await this.repo.create(
      {
        sessionId: session.id,
        bookingId: session.bookingId,
        authorType,
        authorId,
        subjectType:
          authorType === 'CUSTOMER'
            ? ('INSTRUCTOR' as const)
            : ('CUSTOMER' as const),
        subjectId,
        direction,
        overallRating: dto.overallRating,
        comment: dto.comment,
        photos: dto.photos ?? [],
        tags: dto.tags ?? [],
        recommendAgain: dto.recommendAgain,
        // Teacher-to-customer only, and never shown to the customer.
        confidentialNote:
          authorType === 'INSTRUCTOR' ? dto.confidentialNote : null,
        state: flags.length > 0 ? 'FLAGGED' : 'SUBMITTED',
        flagReason: flags.length > 0 ? flags.join(', ') : null,
        submittedAt: now,
        editLockedAt: new Date(
          now.getTime() + policy.editLockHours * 3_600_000,
        ),
      },
      dto.criteria ?? [],
      criteria,
    );

    // A flagged review waits for a moderator rather than publishing.
    const published =
      flags.length > 0
        ? { published: false }
        : await this.publishing.tryPublish(session.id);

    this.logger.log(
      `Review ${review.id} submitted (${direction}) state=${review.state}${
        flags.length ? ` flags=${flags.join(',')}` : ''
      }`,
    );

    return {
      id: review.id,
      state: review.state,
      flagged: flags.length > 0,
      flagReasons: flags,
      visibleToCounterparty: published.published,
      editableUntil: review.editLockedAt,
    };
  }
}
