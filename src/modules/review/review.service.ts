import { Injectable } from '@nestjs/common';
import type { ListReviewsQueryDto } from './dto/admin-review.dto';
import type { SubmitReviewDto } from './dto/review.dto';
import { ReviewAdminListService } from './review-admin-list.service';
import { ReviewAggregateService } from './review-aggregate.service';
import { ReviewEditService } from './review-edit.service';
import { ReviewModerationService } from './review-moderation.service';
import { ReviewPublishService } from './review-publish.service';
import { ReviewReadService } from './review-read.service';
import { ReviewResponseService } from './review-response.service';
import { ReviewSubmitService } from './review-submit.service';

/**
 * What the rest of the app injects for reviews. No rules here: each call goes
 * to the one service that owns it, and the comments live there.
 */
@Injectable()
export class ReviewService {
  constructor(
    private readonly reads: ReviewReadService,
    private readonly submits: ReviewSubmitService,
    private readonly edits: ReviewEditService,
    private readonly publishing: ReviewPublishService,
    private readonly responses: ReviewResponseService,
    private readonly adminLists: ReviewAdminListService,
    private readonly moderation: ReviewModerationService,
    private readonly aggregates: ReviewAggregateService,
  ) {}

  criteriaFor(direction: 'CUSTOMER_TO_INSTRUCTOR' | 'INSTRUCTOR_TO_CUSTOMER') {
    return this.reads.criteriaFor(direction);
  }

  pendingFor(authorType: 'CUSTOMER' | 'INSTRUCTOR', authorId: string) {
    return this.reads.pendingFor(authorType, authorId);
  }

  submit(
    authorType: 'CUSTOMER' | 'INSTRUCTOR',
    authorId: string,
    dto: SubmitReviewDto,
  ) {
    return this.submits.submit(authorType, authorId, dto);
  }

  edit(
    authorType: 'CUSTOMER' | 'INSTRUCTOR',
    authorId: string,
    reviewId: string,
    dto: Partial<SubmitReviewDto>,
  ) {
    return this.edits.edit(authorType, authorId, reviewId, dto);
  }

  tryPublish(sessionId: string) {
    return this.publishing.tryPublish(sessionId);
  }

  publicReviewsOf(instructorId: string, limit?: number) {
    return this.reads.publicReviewsOf(instructorId, limit);
  }

  customerAdvisoryFor(customerId: string) {
    return this.reads.customerAdvisoryFor(customerId);
  }

  reply(instructorId: string, reviewId: string, text: string) {
    return this.responses.reply(instructorId, reviewId, text);
  }

  report(
    reporterType: 'CUSTOMER' | 'INSTRUCTOR',
    reporterId: string,
    reviewId: string,
    reason: string,
  ) {
    return this.responses.report(reporterType, reporterId, reviewId, reason);
  }

  listForAdmin(query: ListReviewsQueryDto) {
    return this.adminLists.listForAdmin(query);
  }

  moderationQueue() {
    return this.adminLists.moderationQueue();
  }

  approve(adminUserId: string, reviewId: string, note?: string) {
    return this.moderation.approve(adminUserId, reviewId, note);
  }

  hide(adminUserId: string, reviewId: string, reason: string) {
    return this.moderation.hide(adminUserId, reviewId, reason);
  }

  recomputeAggregate(
    ...args: Parameters<ReviewAggregateService['recomputeAggregate']>
  ) {
    return this.aggregates.recomputeAggregate(...args);
  }
}
