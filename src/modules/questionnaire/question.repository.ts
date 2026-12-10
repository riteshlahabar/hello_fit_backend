import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import type { Prisma } from '../../generated/prisma/client';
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

  /** All-or-nothing: one transaction, so a failing row rolls every row back. */
  createAll(data: Prisma.QuestionCreateInput[]) {
    return this.prisma.$transaction(data.map((row) => this.prisma.question.create({ data: row })));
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
