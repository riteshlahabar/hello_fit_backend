import { Injectable, NotFoundException } from '@nestjs/common';
import { ErrorCode } from '../../common/errors/error-codes';
import { AuditService } from '../audit/audit.service';
import type { AdminActor } from '../instructor/instructor-actor';
import type {
  ListTrainingQuestionsQueryDto,
  SaveTrainingQuestionDto,
} from './dto/training-question.dto';
import { TrainingQuestionRepository } from './training-question.repository';
import { toAdminTrainingQuestion } from './training-question.tabular';

const DEFAULT_LIMIT = 50;

/** Admin CRUD over the training questions, every write audited. */
@Injectable()
export class AdminTrainingQuestionService {
  constructor(
    private readonly repo: TrainingQuestionRepository,
    private readonly audit: AuditService,
  ) {}

  async list(query: ListTrainingQuestionsQueryDto) {
    const page = query.page ?? 1;
    const limit = query.limit ?? DEFAULT_LIMIT;
    const { rows, total } = await this.repo.list(query, (page - 1) * limit, limit);

    return {
      rows: rows.map(toAdminTrainingQuestion),
      meta: { page, limit, total, pages: Math.max(1, Math.ceil(total / limit)) },
    };
  }

  async create(dto: SaveTrainingQuestionDto, actor: AdminActor) {
    const created = await this.repo.create({
      question: dto.question,
      correctAnswer: dto.correctAnswer,
      sortOrder: dto.sortOrder ?? (await this.repo.nextSortOrder()),
      isActive: dto.isActive ?? true,
    });

    await this.record('training_question.created', null, created, actor);
    return toAdminTrainingQuestion(created);
  }

  async update(id: string, dto: SaveTrainingQuestionDto, actor: AdminActor) {
    const before = await this.mustFind(id);
    const updated = await this.repo.update(id, {
      question: dto.question,
      correctAnswer: dto.correctAnswer,
      sortOrder: dto.sortOrder ?? before.sortOrder,
      isActive: dto.isActive ?? before.isActive,
    });

    await this.record('training_question.updated', before, updated, actor);
    return toAdminTrainingQuestion(updated);
  }

  /** Soft, like the health questions, so the audit trail keeps its row. */
  async remove(id: string, actor: AdminActor) {
    const before = await this.mustFind(id);
    const deleted = await this.repo.softDelete(id);
    await this.record('training_question.deleted', before, deleted, actor);
    return { id };
  }

  private async mustFind(id: string) {
    const row = await this.repo.findById(id);
    if (!row) {
      throw new NotFoundException({
        code: ErrorCode.NOT_FOUND,
        message: 'Training question not found',
      });
    }
    return row;
  }

  private async record(
    action: string,
    before: unknown,
    after: { id: string },
    actor: AdminActor,
  ) {
    await this.audit.record({
      ...actor,
      action,
      entityType: 'TrainingQuestion',
      entityId: after.id,
      before,
      after,
    });
  }
}
