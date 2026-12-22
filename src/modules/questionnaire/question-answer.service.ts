import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ErrorCode } from '../../common/errors/error-codes';
import type { QuestionStage } from '../../generated/prisma/enums';
import { AnswerRepository } from './answer.repository';
import {
  checkAnswers,
  type AnswerFieldError,
  type AnswerInput,
  type PreparedAnswer,
} from './answer.rules';
import { bookingsStillToAnswer } from './answers-due.rules';
import { answersThatStillFit } from './previous-answer.rules';
import { QuestionRepository } from './question.repository';
import { toAnswerView, toAppQuestion } from './question.view';

/**
 * The customer side of the questionnaire: the app's read, the BEFORE_TRAINER
 * check the booking create calls, and the AFTER_BOOKING submit.
 */
@Injectable()
export class QuestionAnswerService {
  constructor(
    private readonly questions: QuestionRepository,
    private readonly answers: AnswerRepository,
  ) {}

  /**
   * One stage's questions. With a `categoryId`, each carries what the caller
   * answered the last time they booked in that category, so a repeat booking
   * opens filled in (client, 22-12-2026). Reads only: the edited answers are
   * saved on the new booking.
   */
  async appQuestions(userId: string, stage: QuestionStage, categoryId?: string) {
    const rows = await this.questions.activeForStage(stage);
    const customerId = categoryId ? await this.answers.customerIdFor(userId) : null;
    if (!categoryId || !customerId) return rows.map((row) => toAppQuestion(row));

    const saved = await this.answers.latestInCategory(
      customerId,
      categoryId,
      rows.map((row) => row.id),
    );
    const previous = answersThatStillFit(rows, saved);
    return rows.map((row) => toAppQuestion(row, previous.get(row.id)));
  }

  /**
   * Called by `BookingService.create` before its transaction. Optional until
   * the apps send answers (`cust` step 4): `undefined` in, `[]` out.
   *
   * When answers are sent they must be complete, and "Yes" answers to
   * restricting questions mean the chosen trainer must hold one of the
   * options in the intersection of their lists — the same rule
   * `GET /providers?questionIds=` filters by (`allowedExperienceFor`),
   * enforced here so the API cannot be called around the filter.
   */
  async prepareBeforeTrainer(
    input: AnswerInput[] | undefined,
    instructorId: string | undefined,
  ): Promise<PreparedAnswer[]> {
    if (input === undefined) return [];

    const active = await this.questions.activeForStage('BEFORE_TRAINER');
    const check = checkAnswers(active, input);
    if (check.errors.length) throw this.refuse(check.errors);

    const allowed = check.allowedExperience;
    if (allowed && instructorId) {
      const option = await this.answers.instructorExperience(instructorId);
      if (!option || !allowed.includes(option)) {
        throw this.refuse([
          {
            field: 'instructorId',
            questionId: '',
            message:
              'Based on your answers, please choose a trainer certified for special populations',
          },
        ]);
      }
    }

    return check.rows;
  }

  /** `POST /app/bookings/:id/answers` — the caller's own booking only. */
  async submitAfterBooking(userId: string, bookingId: string, input: AnswerInput[]) {
    const customerId = await this.answers.customerIdFor(userId);
    const booking = customerId
      ? await this.answers.ownedBooking(bookingId, customerId)
      : null;

    // One 404 whether the booking is missing or someone else's, so the route
    // cannot be used to probe for booking ids.
    if (!booking) {
      throw new NotFoundException({ code: ErrorCode.NOT_FOUND, message: 'Booking not found' });
    }

    const active = await this.questions.activeForStage('AFTER_BOOKING');
    const check = checkAnswers(active, input);
    if (check.errors.length) throw this.refuse(check.errors);

    await this.answers.upsertAll(booking.id, check.rows);
    const saved = await this.answers.listForBooking(
      booking.id,
      active.map((q) => q.id),
    );
    return saved.map(toAnswerView);
  }

  /**
   * Every active AFTER_BOOKING question has an answer row for this booking —
   * the app hides its "Complete your questions" prompt on true. No
   * active question means nothing left to answer, so true.
   */
  async afterBookingAnswered(bookingId: string): Promise<boolean> {
    const active = await this.questions.activeForStage('AFTER_BOOKING');
    if (active.length === 0) return true;
    const answered = await this.answers.countAnswered(
      bookingId,
      active.map((q) => q.id),
    );
    return answered === active.length;
  }

  /**
   * My Bookings' rows, each with `afterBookingDue`: true shows the "Complete
   * your questions" box on that card (client, 22-12-2026). The caller has
   * already scoped the rows to one customer.
   */
  async withAnswersDue<T extends { id: string }>(bookings: T[]) {
    const active = await this.questions.activeForStage('AFTER_BOOKING');
    const answered = await this.answers.answeredIn(bookings.map((b) => b.id));
    const due = bookingsStillToAnswer(
      active.map((q) => q.id),
      answered,
    );
    return bookings.map((b) => ({ ...b, afterBookingDue: due.has(b.id) }));
  }

  /** First message on top, every field's message in `details` for the screen. */
  private refuse(errors: AnswerFieldError[]) {
    return new BadRequestException({
      code: ErrorCode.VALIDATION_FAILED,
      message: errors[0].message,
      details: errors,
    });
  }
}
