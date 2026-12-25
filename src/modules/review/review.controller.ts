import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
} from '@nestjs/common';
import {
  AllowAudience,
  CurrentUser,
  Public,
  RequirePermissions,
} from '../../common/decorators/auth.decorators';
import { ReviewService } from './review.service';
import { ListReviewsQueryDto } from './dto/admin-review.dto';
import { ModerateReviewDto } from './dto/review.dto';

/** Public teacher profile reviews — browsable before signing in. */
@Controller()
export class PublicReviewController {
  constructor(private readonly reviews: ReviewService) {}

  @Public()
  @Get('instructors/:id/reviews')
  async forInstructor(
    @Param('id', ParseUUIDPipe) id: string,
    @Query('limit') limit?: string,
  ) {
    const parsed = Number(limit);
    const take = Number.isFinite(parsed) ? Math.min(50, Math.max(1, parsed)) : 20;

    return { data: await this.reviews.publicReviewsOf(id, take) };
  }
}

/** Moderation queue and decisions (spec 5.7). */
@Controller('admin')
@AllowAudience('admin')
export class AdminReviewController {
  constructor(private readonly reviews: ReviewService) {}

  /**
   * PDF 6.10 — the review table. Customer-to-provider only; the
   * instructor-to-customer direction and its confidential note are never
   * returned here.
   */
  @RequirePermissions('reviews:view')
  @Get('reviews')
  async list(@Query() query: ListReviewsQueryDto) {
    const { rows, meta } = await this.reviews.listForAdmin(query);
    return { data: rows, meta };
  }

  @RequirePermissions('reviews:view')
  @Get('reviews/moderation-queue')
  async queue() {
    const rows = await this.reviews.moderationQueue();
    return { data: rows, meta: { count: rows.length } };
  }

  @RequirePermissions('reviews:approve')
  @Post('reviews/:id/approve')
  async approve(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ModerateReviewDto,
    @CurrentUser('id') adminUserId: string,
  ) {
    return {
      data: await this.reviews.approve(adminUserId, id, dto.reason),
      message: 'Review approved',
    };
  }

  @RequirePermissions('reviews:edit')
  @Post('reviews/:id/hide')
  async hide(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ModerateReviewDto,
    @CurrentUser('id') adminUserId: string,
  ) {
    return {
      data: await this.reviews.hide(adminUserId, id, dto.reason),
      message: 'Review hidden',
    };
  }
}
