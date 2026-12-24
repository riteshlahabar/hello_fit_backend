import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module';
import { ReviewExportService } from './review-export.service';
import {
  AdminHomeReviewController,
  HomeReviewController,
} from './review-home.controller';
import { ReviewHomeService } from './review-home.service';
import {
  AdminReviewController,
  CustomerReviewController,
  InstructorReviewController,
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
    ReviewWindowService,
    ReviewHomeService,
    ReviewExportService,
  ],
  exports: [ReviewService],
})
export class ReviewModule {}
