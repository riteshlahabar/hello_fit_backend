import { Injectable } from '@nestjs/common';
import { oneAtATime } from '../../prisma/add-or-restore';
import { PrismaService } from '../../prisma/prisma.service';
import type { Prisma, Question } from '../../generated/prisma/client';
import type { QuestionStage } from '../../generated/prisma/enums';

/** Prisma access for `questions`. Soft-deleted rows are invisible everywhere. */
@Injectable()
export class QuestionRepository {
  constructor(private readonly prisma: PrismaService) {}

  async list(
    where: Prisma.QuestionWhereInput,
    orderBy: Prisma.QuestionOrderByWithRelationInput[],
    skip: number,
    take: number,
  ) {
    const scoped = { ...where, deletedAt: null };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.question.findMany({ where: scoped, orderBy, skip, take }),
      this.prisma.question.count({ where: scoped }),
    ]);
    return { rows, total };
  }

  /** Active questions of one stage, in the admin's order — the app read and the answer check. */
  activeForStage(stage: QuestionStage) {
    return this.prisma.question.findMany({
      where: { stage, isActive: true, deletedAt: null },
      orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
    });
  }

  findById(id: string) {
    return this.prisma.question.findFirst({ where: { id, deletedAt: null } });
  }

  /** Next free position at the end of a stage's list. */
  async nextSortOrder(stage: QuestionStage): Promise<number> {
    const last = await this.prisma.question.aggregate({
      where: { stage, deletedAt: null },
      _max: { sortOrder: true },
    });
    return (last._max.sortOrder ?? 0) + 1;
  }

  create(data: Prisma.QuestionCreateInput) {
    return this.prisma.question.create({ data });
  }

  /**
   * All-or-nothing, and one import at a time: `plan` sees every stored
   * question, and a second import sees what the first one added.
   */
  importAll(
    plan: (existing: Question[]) => {
      add: Prisma.QuestionCreateInput[];
      update: { id: string; data: Prisma.QuestionUpdateInput }[];
    },
  ) {
    return oneAtATime(this.prisma, 'questions-import', async (tx) => {
      const existing = await tx.question.findMany({
        where: { deletedAt: null },
        orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
      });
      const { add, update } = plan(existing);
      const added: Question[] = [];
      const updated: Question[] = [];
      for (const data of add) added.push(await tx.question.create({ data }));
      for (const { id, data } of update) {
        updated.push(await tx.question.update({ where: { id }, data }));
      }
      return { added, updated };
    }, 60_000);
  }

  update(id: string, data: Prisma.QuestionUpdateInput) {
    return this.prisma.question.update({ where: { id }, data });
  }

  softDelete(id: string) {
    return this.prisma.question.update({
      where: { id },
      data: { deletedAt: new Date(), isActive: false },
    });
  }

  findMany(ids: string[]) {
    return this.prisma.question.findMany({
      where: { id: { in: ids }, deletedAt: null },
      select: { id: true, stage: true },
    });
  }

  /** Positions 1..n in the order given, in one transaction. */
  async reorder(ids: string[]): Promise<void> {
    await this.prisma.$transaction(
      ids.map((id, index) =>
        this.prisma.question.update({ where: { id }, data: { sortOrder: index + 1 } }),
      ),
    );
  }
}
