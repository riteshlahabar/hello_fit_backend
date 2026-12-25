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
  ReplyReviewDto,
  SubmitReviewDto,
} from './dto/review.dto';

/** Instructor side: reviews given and received (spec 6.3, Profile tab). */
@Controller('app/instructor')
@AllowAudience('app')
@Roles('INSTRUCTOR')
export class InstructorReviewController {
  constructor(
    private readonly reviews: ReviewService,
    private readonly prisma: PrismaService,
  ) {}

  @Get('reviews/criteria')
  async criteria() {
    return { data: await this.reviews.criteriaFor('INSTRUCTOR_TO_CUSTOMER') };
  }

  @Get('reviews/pending')
  async pending(@CurrentUser('id') userId: string) {
    const instructorId = await this.instructorId(userId);
    const sessions = await this.reviews.pendingFor('INSTRUCTOR', instructorId);

    return { data: sessions, meta: { count: sessions.length } };
  }

  @Post('reviews')
  async submit(
    @Body() dto: SubmitReviewDto,
    @CurrentUser('id') userId: string,
  ) {
    const instructorId = await this.instructorId(userId);
    const result = await this.reviews.submit('INSTRUCTOR', instructorId, dto);

    return { data: result, message: 'Review submitted' };
  }

  @Patch('reviews/:id')
  async edit(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: EditReviewDto,
    @CurrentUser('id') userId: string,
  ) {
    const instructorId = await this.instructorId(userId);
    return {
      data: await this.reviews.edit('INSTRUCTOR', instructorId, id, dto),
    };
  }

  /** My ratings and every published customer review of me. */
  @Get('reviews/received')
  async received(@CurrentUser('id') userId: string) {
    const instructorId = await this.instructorId(userId);
    const result = await this.reviews.publicReviewsOf(instructorId, 50);

    return { data: result };
  }

  @Post('reviews/:id/reply')
  async reply(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ReplyReviewDto,
    @CurrentUser('id') userId: string,
  ) {
    const instructorId = await this.instructorId(userId);
    return {
      data: await this.reviews.reply(instructorId, id, dto.text),
      message: 'Reply posted',
    };
  }

  /**
   * Advisory on a customer before arriving: band and tags only. The raw trust
   * score and other teachers' confidential notes are deliberately absent
   * (spec 4.3).
   */
  @Get('customers/:id/advisory')
  async advisory(
    @Param('id', ParseUUIDPipe) customerId: string,
    @CurrentUser('id') userId: string,
  ) {
    const instructorId = await this.instructorId(userId);

    // Only for a customer this teacher actually has a session with.
    const related = await this.prisma.bookingSession.count({
      where: {
        instructorId,
        deletedAt: null,
        booking: { customerId },
      },
    });

    if (related === 0) {
      throw new NotFoundException({
        code: ErrorCode.NOT_FOUND,
        message: 'No session with this customer',
      });
    }

    return { data: await this.reviews.customerAdvisoryFor(customerId) };
  }

  private async instructorId(userId: string): Promise<string> {
    const profile = await this.prisma.instructorProfile.findFirst({
      where: { userId, deletedAt: null },
      select: { id: true },
    });

    if (!profile) {
      throw new NotFoundException({
        code: ErrorCode.NOT_FOUND,
        message: 'No instructor profile on this account',
      });
    }

    return profile.id;
  }
}
