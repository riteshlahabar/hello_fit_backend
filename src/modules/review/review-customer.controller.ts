import {
  Body,
  Controller,
  Get,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
} from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { ErrorCode } from '../../common/errors/error-codes';
import {
  AllowAudience,
  CurrentUser,
  Roles,
} from '../../common/decorators/auth.decorators';
import { ReviewService } from './review.service';
import {
  EditReviewDto,
  ReportReviewDto,
  SubmitReviewDto,
} from './dto/review.dto';

/** Customer side of the review system (spec 6.2, Bookings tab). */
@Controller('app/customer')
@AllowAudience('app')
@Roles('CUSTOMER')
export class CustomerReviewController {
  constructor(
    private readonly reviews: ReviewService,
    private readonly prisma: PrismaService,
  ) {}

  @Get('reviews/criteria')
  async criteria() {
    return { data: await this.reviews.criteriaFor('CUSTOMER_TO_INSTRUCTOR') };
  }

  /** Completed sessions still awaiting this customer's review. */
  @Get('reviews/pending')
  async pending(@CurrentUser('id') userId: string) {
    const customerId = await this.customerId(userId);
    const sessions = await this.reviews.pendingFor('CUSTOMER', customerId);

    return { data: sessions, meta: { count: sessions.length } };
  }

  @Post('reviews')
  async submit(
    @Body() dto: SubmitReviewDto,
    @CurrentUser('id') userId: string,
  ) {
    const customerId = await this.customerId(userId);
    const result = await this.reviews.submit('CUSTOMER', customerId, dto);

    return {
      data: result,
      message: result.flagged
        ? 'Thanks. Your review is being checked before it appears.'
        : 'Thanks for your review.',
    };
  }

  @Patch('reviews/:id')
  async edit(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: EditReviewDto,
    @CurrentUser('id') userId: string,
  ) {
    const customerId = await this.customerId(userId);
    return { data: await this.reviews.edit('CUSTOMER', customerId, id, dto) };
  }

  /** My reviews, and the teacher replies to them (spec 6.2, Profile tab). */
  @Get('reviews/mine')
  async mine(@CurrentUser('id') userId: string) {
    const customerId = await this.customerId(userId);

    const rows = await this.prisma.review.findMany({
      where: { authorType: 'CUSTOMER', authorId: customerId, deletedAt: null },
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        overallRating: true,
        comment: true,
        tags: true,
        state: true,
        publishedAt: true,
        editLockedAt: true,
        reply: true,
        repliedAt: true,
        session: {
          select: {
            sessionDate: true,
            service: { select: { name: true } },
            instructor: { select: { name: true, photoUrl: true } },
          },
        },
      },
    });

    return { data: rows, meta: { count: rows.length } };
  }

  @Post('reviews/:id/report')
  async report(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ReportReviewDto,
    @CurrentUser('id') userId: string,
  ) {
    const customerId = await this.customerId(userId);
    const result = await this.reviews.report(
      'CUSTOMER',
      customerId,
      id,
      dto.reason,
    );

    return { data: result, message: 'Reported for moderation' };
  }

  private async customerId(userId: string): Promise<string> {
    const profile = await this.prisma.customerProfile.findFirst({
      where: { userId, deletedAt: null },
      select: { id: true },
    });

    if (!profile) {
      throw new NotFoundException({
        code: ErrorCode.NOT_FOUND,
        message: 'Complete your profile first',
      });
    }

    return profile.id;
  }
}
