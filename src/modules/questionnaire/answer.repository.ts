import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import type { PreparedAnswer } from './answer.rules';

/** Prisma access for `booking_question_answers` and the ownership read before it. */
@Injectable()
export class AnswerRepository {
  constructor(private readonly prisma: PrismaService) {}

  /** The caller's customer profile id, from the token's user id. */
  async customerIdFor(userId: string): Promise<string | null> {
    const profile = await this.prisma.customerProfile.findFirst({
      where: { userId, deletedAt: null },
      select: { id: true },
    });
    return profile?.id ?? null;
  }

  /** The booking, only if it belongs to this customer — the IDOR check. */
  ownedBooking(bookingId: string, customerId: string) {
    return this.prisma.booking.findFirst({
      where: { id: bookingId, customerId, deletedAt: null },
      select: { id: true },
    });
  }

  /**
   * This customer's answers to these questions, from their latest booking in
   * the category that answered any of them. `customerId` comes from the token
   * and is in the `where`, so no other customer's row can be reached.
   */
  async latestInCategory(customerId: string, categoryId: string, questionIds: string[]) {
    const asked = { questionId: { in: questionIds } };
    const booking = await this.prisma.booking.findFirst({
      where: {
        customerId,
        deletedAt: null,
        service: { categoryId },
        questionAnswers: { some: asked },
      },
      orderBy: { createdAt: 'desc' },
      select: {
        questionAnswers: {
          where: asked,
          select: { questionId: true, answer: true, details: true, createdAt: true },
        },
      },
    });
    return booking?.questionAnswers ?? [];
  }

  /** Insert-or-replace, one row per question, in one transaction. */
  async upsertAll(bookingId: string, rows: PreparedAnswer[]): Promise<void> {
    await this.prisma.$transaction(
      rows.map((row) =>
        this.prisma.bookingQuestionAnswer.upsert({
          where: { bookingId_questionId: { bookingId, questionId: row.questionId } },
          create: { bookingId, ...row },
          update: { questionText: row.questionText, answer: row.answer, details: row.details },
        }),
      ),
    );
  }

  /** The trainer's experience option key, for the restricted-booking check. */
  async instructorExperience(instructorId: string): Promise<string | null> {
    const row = await this.prisma.instructorProfile.findFirst({
      where: { id: instructorId },
      select: { experienceOption: true },
    });
    return row?.experienceOption ?? null;
  }

  countAnswered(bookingId: string, questionIds: string[]) {
    return this.prisma.bookingQuestionAnswer.count({
      where: { bookingId, questionId: { in: questionIds } },
    });
  }

  /** Which questions each of these bookings has answered, both stages. */
  answeredIn(bookingIds: string[]) {
    return this.prisma.bookingQuestionAnswer.findMany({
      where: { bookingId: { in: bookingIds } },
      select: { bookingId: true, questionId: true },
    });
  }

  listForBooking(bookingId: string, questionIds: string[]) {
    return this.prisma.bookingQuestionAnswer.findMany({
      where: { bookingId, questionId: { in: questionIds } },
      orderBy: { question: { sortOrder: 'asc' } },
    });
  }
}
