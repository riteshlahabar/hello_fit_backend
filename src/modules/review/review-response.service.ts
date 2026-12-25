import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { ErrorCode } from '../../common/errors/error-codes';

/** Answering a review: the reply and the report. */
@Injectable()
export class ReviewResponseService {
  constructor(private readonly prisma: PrismaService) {}

  /** The teacher's single permitted reply to a published review. */
  async reply(instructorId: string, reviewId: string, text: string) {
    const review = await this.prisma.review.findFirst({
      where: {
        id: reviewId,
        subjectType: 'INSTRUCTOR',
        subjectId: instructorId,
        state: 'PUBLISHED',
        deletedAt: null,
      },
      select: { id: true, reply: true },
    });

    if (!review) {
      throw new NotFoundException({
        code: ErrorCode.NOT_FOUND,
        message: 'Published review not found',
      });
    }

    if (review.reply) {
      throw new ConflictException({
        code: ErrorCode.DUPLICATE_RESOURCE,
        message: 'You have already replied to this review',
      });
    }

    return this.prisma.review.update({
      where: { id: reviewId },
      data: { reply: text, repliedAt: new Date() },
      select: { id: true, reply: true, repliedAt: true },
    });
  }

  /** Either side reports a published review (spec 4.5). */
  async report(
    reporterType: 'CUSTOMER' | 'INSTRUCTOR',
    reporterId: string,
    reviewId: string,
    reason: string,
  ) {
    const review = await this.prisma.review.findFirst({
      where: { id: reviewId, deletedAt: null },
      select: { id: true, state: true },
    });

    if (!review) {
      throw new NotFoundException({
        code: ErrorCode.NOT_FOUND,
        message: 'Review not found',
      });
    }

    const report = await this.prisma.$transaction(async (tx) => {
      const created = await tx.reviewReport.create({
        data: {
          reviewId,
          reportedBy: reporterType,
          reportedById: reporterId,
          reason,
        },
      });

      // The state stays as it is until an admin decides. Anyone signed in can
      // send a report, so hiding on receipt let one stranger take down any
      // review. The open report is what puts it in the moderation queue.
      await tx.review.update({
        where: { id: reviewId },
        data: { flagReason: `Reported: ${reason}` },
      });

      return created;
    });

    return { reportId: report.id, state: review.state };
  }
}
