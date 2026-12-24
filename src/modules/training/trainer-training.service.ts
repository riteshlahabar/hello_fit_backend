import { ConflictException, ForbiddenException, Injectable } from '@nestjs/common';
import { formatDate } from '../../common/dates/format';
import { ErrorCode } from '../../common/errors/error-codes';
import { PrismaService } from '../../prisma/prisma.service';
import { resolveCaller } from '../availability/instructor-gate';
import { TrainingQuestionRepository } from './training-question.repository';
import { markTraining, type TrainingAnswer } from './training.rules';

/**
 * The trainer's side of the training. The trainer is always the token's own,
 * and the correct answers never leave this class.
 */
@Injectable()
export class TrainerTrainingService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly repo: TrainingQuestionRepository,
  ) {}

  /**
   * `required` is what the app gates on: questions exist and are not passed
   * yet. A trainer who has completed is sent no questions, whatever admin
   * added since.
   */
  async view(userId: string) {
    const { trainingCompletedAt } = await this.requireApproved(userId);
    if (trainingCompletedAt) {
      return {
        required: false,
        completedAt: formatDate(trainingCompletedAt),
        questions: [],
      };
    }

    const active = await this.repo.active();
    return {
      required: active.length > 0,
      completedAt: null,
      questions: active.map(({ id, question }) => ({ id, question })),
    };
  }

  /** Marks one attempt. Nothing about it is stored except a pass date. */
  async submit(userId: string, answers: TrainingAnswer[]) {
    const { instructorId, trainingCompletedAt } = await this.requireApproved(userId);
    if (trainingCompletedAt) return this.passed(trainingCompletedAt);

    const wrong = markTraining(await this.repo.active(), answers);
    if (wrong === null) {
      throw new ConflictException({
        code: ErrorCode.TRAINING_QUESTIONS_CHANGED,
        message: 'The training questions have changed. Please answer the updated list.',
      });
    }
    if (wrong.length > 0) {
      return { passed: false, completedAt: null, wrongQuestionIds: wrong };
    }

    const now = new Date();
    await this.repo.markCompleted(instructorId, now);
    return this.passed(now);
  }

  private passed(at: Date) {
    return {
      passed: true,
      completedAt: formatDate(at),
      wrongQuestionIds: [] as string[],
    };
  }

  private async requireApproved(userId: string) {
    const caller = await resolveCaller(this.prisma, userId);
    if (!caller.approved) {
      throw new ForbiddenException({
        code: ErrorCode.ONBOARDING_INCOMPLETE,
        message: 'Your profile must be approved before you can start the training',
      });
    }
    return caller;
  }
}
