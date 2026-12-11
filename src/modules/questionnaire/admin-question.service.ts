import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ErrorCode } from '../../common/errors/error-codes';
import { AuditService } from '../audit/audit.service';
import { checkQuestion, type QuestionShape } from './question.rules';
import { QuestionRepository } from './question.repository';
import { toAdminQuestion } from './question.view';
import type { ListQuestionsQueryDto, SaveQuestionDto } from './dto/question.dto';

/** Who acted, for the audit trail. Same shape as the CMS's. */
export interface AdminActor {
  adminUserId: string;
  ipAddress?: string;
  requestId?: string;
}

const DEFAULT_LIMIT = 50;

/**
 * Admin CRUD over the one common questionnaire (client docx, 10-12-2026).
 * Every write is audited before/after (spec 10.1), like every admin screen.
 */
@Injectable()
export class AdminQuestionService {
  constructor(
    private readonly repo: QuestionRepository,
    private readonly audit: AuditService,
  ) {}

  async list(query: ListQuestionsQueryDto) {
    const page = query.page ?? 1;
    const limit = query.limit ?? DEFAULT_LIMIT;
    const dir = query.sortDir ?? 'asc';
    const sortBy = query.sortBy ?? 'sortOrder';

    const { rows, total } = await this.repo.list(
      {
        ...(query.stage ? { stage: query.stage } : {}),
        ...(query.isActive !== undefined ? { isActive: query.isActive } : {}),
        ...(query.q ? { question: { contains: query.q, mode: 'insensitive' as const } } : {}),
      },
      [{ stage: 'asc' }, { [sortBy]: dir }, { createdAt: 'asc' }],
      (page - 1) * limit,
      limit,
    );

    return {
      rows: rows.map(toAdminQuestion),
      meta: { page, limit, total, pages: Math.max(1, Math.ceil(total / limit)) },
    };
  }

  async create(dto: SaveQuestionDto, actor: AdminActor) {
    const allowedExperienceOptions = dto.allowedExperienceOptions ?? [];
    const options = this.options({
      stage: dto.stage,
      answerType: dto.answerType,
      options: dto.options,
      allowedExperienceOptions,
    });
    const created = await this.repo.create({
      question: dto.question.trim(),
      stage: dto.stage,
      answerType: dto.answerType,
      options,
      allowedExperienceOptions,
      sortOrder: dto.sortOrder ?? (await this.repo.nextSortOrder(dto.stage)),
      isActive: dto.isActive ?? true,
    });

    await this.record('question.created', null, created, actor);
    return toAdminQuestion(created);
  }

  async update(id: string, dto: SaveQuestionDto, actor: AdminActor) {
    const before = await this.mustFind(id);
    // A field the form left out keeps its value; the rules run on the merged row.
    const allowedExperienceOptions =
      dto.allowedExperienceOptions ?? before.allowedExperienceOptions;
    const options = this.options({
      stage: dto.stage,
      answerType: dto.answerType,
      options: dto.options,
      allowedExperienceOptions,
    });

    const updated = await this.repo.update(id, {
      question: dto.question.trim(),
      stage: dto.stage,
      answerType: dto.answerType,
      options,
      allowedExperienceOptions,
      sortOrder: dto.sortOrder ?? before.sortOrder,
      isActive: dto.isActive ?? before.isActive,
    });

    await this.record('question.updated', before, updated, actor);
    return toAdminQuestion(updated);
  }

  /** Soft: answers already given keep pointing at the row (FK is RESTRICT). */
  async remove(id: string, actor: AdminActor) {
    const before = await this.mustFind(id);
    const deleted = await this.repo.softDelete(id);
    await this.record('question.deleted', before, deleted, actor);
    return { id };
  }

  /**
   * New order for one stage. The list must name every question of that stage
   * exactly once — a partial list would leave two rows on the same position.
   */
  async reorder(ids: string[], actor: AdminActor) {
    const found = await this.repo.findMany(ids);
    if (found.length !== ids.length) {
      throw this.invalid('ids', 'One or more ids are not questions');
    }

    const stages = new Set(found.map((q) => q.stage));
    if (stages.size !== 1) {
      throw this.invalid('ids', 'All ids must belong to the same stage');
    }

    const [stage] = [...stages];
    const all = await this.repo.list({ stage }, [{ sortOrder: 'asc' }], 0, 500);
    if (all.total !== ids.length) {
      throw this.invalid('ids', `ids must list all ${all.total} questions of ${stage}`);
    }

    await this.repo.reorder(ids);
    await this.audit.record({
      adminUserId: actor.adminUserId,
      action: 'question.reordered',
      entityType: 'Question',
      before: all.rows.map((q) => q.id),
      after: ids,
      ipAddress: actor.ipAddress,
      requestId: actor.requestId,
    });

    return this.list({ stage, limit: 100 });
  }

  private options(shape: QuestionShape): string[] {
    const result = checkQuestion(shape);
    if ('error' in result) throw this.invalid(result.error.field, result.error.message);
    return result.options;
  }

  private async mustFind(id: string) {
    const row = await this.repo.findById(id);
    if (!row) {
      throw new NotFoundException({ code: ErrorCode.NOT_FOUND, message: 'Question not found' });
    }
    return row;
  }

  private invalid(field: string, message: string) {
    return new BadRequestException({
      code: ErrorCode.VALIDATION_FAILED,
      message,
      details: [{ field, message }],
    });
  }

  private async record(action: string, before: unknown, after: { id: string }, actor: AdminActor) {
    await this.audit.record({
      adminUserId: actor.adminUserId,
      action,
      entityType: 'Question',
      entityId: after.id,
      before,
      after,
      ipAddress: actor.ipAddress,
      requestId: actor.requestId,
    });
  }
}
