import { Injectable } from '@nestjs/common';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import {
  readTable,
  rowErrors,
  type RowError,
  type UploadedSheet,
} from '../../common/tabular/tabular-reader';
import { writeTable, type TabularFile } from '../../common/tabular/tabular-writer';
import type { TabularFormat } from '../../common/tabular/tabular-format';
import { AuditService } from '../audit/audit.service';
import type { QuestionStage } from '../../generated/prisma/enums';
import type { AdminActor } from './admin-question.service';
import { checkQuestion } from './question.rules';
import { QuestionRepository } from './question.repository';
import {
  IMPORT_FIELD_BY_HEADER,
  QUESTION_COLUMNS,
  rowToPlain,
  unknownTier,
} from './question-tabular';
import { toAdminQuestion } from './question.view';
import { SaveQuestionDto, type ListQuestionsQueryDto } from './dto/question.dto';

/** Transport cap and service cap agree — the controller's Multer limit reads this. */
export const IMPORT_MAX_BYTES = 2 * 1024 * 1024;
const IMPORT_MAX_ROWS = 500;
const EXPORT_MAX_ROWS = 5000;
const REQUIRED_HEADERS = ['question', 'stage', 'answer type'];

/**
 * Export and import of the questionnaire, over the shared `common/tabular`
 * helper. Import is all-or-nothing: every row is checked with the create
 * rules first, and one bad row writes nothing.
 */
@Injectable()
export class QuestionImportService {
  constructor(
    private readonly repo: QuestionRepository,
    private readonly audit: AuditService,
  ) {}

  async export(format: TabularFormat, query: ListQuestionsQueryDto): Promise<TabularFile> {
    const { rows } = await this.repo.list(
      {
        ...(query.stage ? { stage: query.stage } : {}),
        ...(query.isActive !== undefined ? { isActive: query.isActive } : {}),
        ...(query.q ? { question: { contains: query.q, mode: 'insensitive' as const } } : {}),
      },
      [{ stage: 'asc' }, { [query.sortBy ?? 'sortOrder']: query.sortDir ?? 'asc' }],
      0,
      EXPORT_MAX_ROWS,
    );
    return writeTable(format, 'questions', QUESTION_COLUMNS, rows.map(toAdminQuestion));
  }

  async import(file: UploadedSheet | undefined, actor: AdminActor) {
    const sheet = await readTable(file, { maxBytes: IMPORT_MAX_BYTES, maxRows: IMPORT_MAX_ROWS });

    const missing = REQUIRED_HEADERS.filter((h) => !(h in sheet[0].cells));
    if (missing.length) {
      throw rowErrors(
        missing.map((h) => ({ row: 1, field: IMPORT_FIELD_BY_HEADER[h], message: `Missing column "${h}"` })),
      );
    }

    const errors: RowError[] = [];
    const valid: { row: number; dto: SaveQuestionDto; options: string[] }[] = [];

    for (const { row, cells } of sheet) {
      const badTier = unknownTier(cells);
      if (badTier) {
        errors.push({ row, field: 'allowedExperienceOptions', message: badTier });
        continue;
      }
      const dto = plainToInstance(SaveQuestionDto, rowToPlain(cells));
      const found = validateSync(dto, { whitelist: true });
      if (found.length) {
        for (const e of found) {
          errors.push({ row, field: e.property, message: Object.values(e.constraints ?? {})[0] ?? 'Invalid' });
        }
        continue;
      }
      const checked = checkQuestion({
        stage: dto.stage,
        answerType: dto.answerType,
        options: dto.options,
        allowedExperienceOptions: dto.allowedExperienceOptions ?? [],
      });
      if ('error' in checked) {
        errors.push({ row, ...checked.error });
        continue;
      }
      valid.push({ row, dto, options: checked.options });
    }
    if (errors.length) throw rowErrors(errors);

    const next: Record<QuestionStage, number> = {
      BEFORE_TRAINER: await this.repo.nextSortOrder('BEFORE_TRAINER'),
      AFTER_BOOKING: await this.repo.nextSortOrder('AFTER_BOOKING'),
    };
    const created = await this.repo.createAll(
      valid.map(({ dto, options }) => ({
        question: dto.question.trim(),
        stage: dto.stage,
        answerType: dto.answerType,
        options,
        allowedExperienceOptions: dto.allowedExperienceOptions ?? [],
        sortOrder: dto.sortOrder ?? next[dto.stage]++,
        isActive: dto.isActive ?? true,
      })),
    );

    await this.audit.record({
      adminUserId: actor.adminUserId,
      action: 'question.imported',
      entityType: 'Question',
      after: created.map((q) => q.id),
      reason: `${created.length} rows from ${file?.originalname ?? 'file'}`,
      ipAddress: actor.ipAddress,
      requestId: actor.requestId,
    });

    return { imported: created.length, rows: created.map(toAdminQuestion) };
  }
}
