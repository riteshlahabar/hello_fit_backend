import { Injectable } from '@nestjs/common';
import type { Prisma, TrainingQuestion } from '../../generated/prisma/client';
import { oneAtATime } from '../../prisma/add-or-restore';
import { PrismaService } from '../../prisma/prisma.service';
import type { ListTrainingQuestionsQueryDto } from './dto/training-question.dto';
import { ACTIVE_TRAINING } from './training-gate';

/** Prisma access for `training_questions`. Soft-deleted rows are invisible. */
@Injectable()
export class TrainingQuestionRepository {
  constructor(private readonly prisma: PrismaService) {}

  /** The admin's filters and sort; the list and the export share it. */
  async list(query: ListTrainingQuestionsQueryDto, skip: number, take: number) {
    const where: Prisma.TrainingQuestionWhereInput = {
      deletedAt: null,
      ...(query.isActive === undefined ? {} : { isActive: query.isActive }),
      ...(query.q ? { question: { contains: query.q, mode: 'insensitive' } } : {}),
    };
    const orderBy: Prisma.TrainingQuestionOrderByWithRelationInput[] = [
      { [query.sortBy ?? 'sortOrder']: query.sortDir ?? 'asc' },
      { createdAt: 'asc' },
      { id: 'asc' },
    ];

    const [rows, total] = await this.prisma.$transaction([
      this.prisma.trainingQuestion.findMany({ where, orderBy, skip, take }),
      this.prisma.trainingQuestion.count({ where }),
    ]);
    return { rows, total };
  }

  /** What a trainer is asked today, in the admin's order. */
  active() {
    return this.prisma.trainingQuestion.findMany({
      where: ACTIVE_TRAINING,
      orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }],
      select: { id: true, question: true, correctAnswer: true },
    });
  }

  findById(id: string) {
    return this.prisma.trainingQuestion.findFirst({ where: { id, deletedAt: null } });
  }

  /** Next free position at the end of the list. */
  async nextSortOrder(): Promise<number> {
    const last = await this.prisma.trainingQuestion.aggregate({
      where: { deletedAt: null },
      _max: { sortOrder: true },
    });
    return (last._max.sortOrder ?? 0) + 1;
  }

  create(data: Prisma.TrainingQuestionCreateInput) {
    return this.prisma.trainingQuestion.create({ data });
  }

  /**
   * All-or-nothing, and one import at a time: `plan` sees every stored
   * question, and a second import sees what the first one added.
   */
  importAll(
    plan: (existing: TrainingQuestion[]) => {
      add: Prisma.TrainingQuestionCreateInput[];
      update: { id: string; data: Prisma.TrainingQuestionUpdateInput }[];
    },
  ) {
    return oneAtATime(this.prisma, 'training-questions-import', async (tx) => {
      const existing = await tx.trainingQuestion.findMany({
        where: { deletedAt: null },
        orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
      });
      const { add, update } = plan(existing);
      const added: TrainingQuestion[] = [];
      const updated: TrainingQuestion[] = [];
      for (const data of add) {
        added.push(await tx.trainingQuestion.create({ data }));
      }
      for (const { id, data } of update) {
        updated.push(await tx.trainingQuestion.update({ where: { id }, data }));
      }
      return { added, updated };
    }, 60_000);
  }

  update(id: string, data: Prisma.TrainingQuestionUpdateInput) {
    return this.prisma.trainingQuestion.update({ where: { id }, data });
  }

  softDelete(id: string) {
    return this.update(id, { deletedAt: new Date(), isActive: false });
  }

  /** Stamps the date once: a second submit never moves the first one. */
  async markCompleted(instructorId: string, at: Date): Promise<void> {
    await this.prisma.instructorProfile.updateMany({
      where: { id: instructorId, trainingCompletedAt: null },
      data: { trainingCompletedAt: at },
    });
  }
}
