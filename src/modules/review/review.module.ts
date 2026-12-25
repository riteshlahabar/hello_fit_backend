import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module';
import { ReviewAdminListService } from './review-admin-list.service';
import { ReviewAggregateService } from './review-aggregate.service';
import { CustomerReviewController } from './review-customer.controller';
import { ReviewEditService } from './review-edit.service';
import { ReviewExportService } from './review-export.service';
import {
  AdminHomeReviewController,
  HomeReviewController,
} from './review-home.controller';
import { ReviewHomeService } from './review-home.service';
import { InstructorReviewController } from './review-instructor.controller';
import { ReviewModerationService } from './review-moderation.service';
import { ReviewPublishService } from './review-publish.service';
import { ReviewReadService } from './review-read.service';
import { ReviewResponseService } from './review-response.service';
import { ReviewStandingService } from './review-standing.service';
import { ReviewSubmitRepository } from './review-submit.repository';
import { ReviewSubmitService } from './review-submit.service';
import {
  AdminReviewController,
  PublicReviewController,
} from './review.controller';
import { ReviewService } from './review.service';
import { ReviewWindowService } from './review-window.service';

@Module({
  imports: [AuditModule],
  controllers: [
    CustomerReviewController,
    InstructorReviewController,
    PublicReviewController,
    AdminReviewController,
    AdminHomeReviewController,
    HomeReviewController,
  ],
  providers: [
    ReviewService,
    ReviewReadService,
    ReviewSubmitService,
    ReviewSubmitRepository,
    ReviewEditService,
    ReviewPublishService,
    ReviewAggregateService,
    ReviewStandingService,
    ReviewResponseService,
    ReviewAdminListService,
    ReviewModerationService,
    ReviewWindowService,
    ReviewHomeService,
    ReviewExportService,
  ],
  exports: [ReviewService],
})
export class ReviewModule {}
