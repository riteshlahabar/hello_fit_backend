import { Injectable } from '@nestjs/common';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import type { TabularFormat } from '../../common/tabular/tabular-format';
import {
  readTable,
  rowErrors,
  type RowError,
  type UploadedSheet,
} from '../../common/tabular/tabular-reader';
import { writeTable, type TabularFile } from '../../common/tabular/tabular-writer';
import { AuditService } from '../audit/audit.service';
import type { AdminActor } from '../instructor/instructor-actor';
import {
  SaveTrainingQuestionDto,
  type ListTrainingQuestionsQueryDto,
} from './dto/training-question.dto';
import { TrainingQuestionRepository } from './training-question.repository';
import {
  FIELD_BY_HEADER,
  REQUIRED_HEADERS,
  TRAINING_COLUMNS,
  rowToPlain,
  toAdminTrainingQuestion,
} from './training-question.tabular';

/** Transport cap and service cap agree: the controller's Multer limit reads this. */
export const IMPORT_MAX_BYTES = 2 * 1024 * 1024;
const IMPORT_MAX_ROWS = 500;
const EXPORT_MAX_ROWS = 5000;

/**
 * Export and import over the shared `common/tabular` helper. Import is
 * all-or-nothing: one bad row writes nothing.
 */
@Injectable()
export class TrainingQuestionIoService {
  constructor(
    private readonly repo: TrainingQuestionRepository,
    private readonly audit: AuditService,
  ) {}

  async export(
    format: TabularFormat,
    query: ListTrainingQuestionsQueryDto,
  ): Promise<TabularFile> {
    const { rows } = await this.repo.list(query, 0, EXPORT_MAX_ROWS);
    return writeTable(
      format,
      'training-questions',
      TRAINING_COLUMNS,
      rows.map(toAdminTrainingQuestion),
    );
  }

  async import(file: UploadedSheet | undefined, actor: AdminActor) {
    const sheet = await readTable(file, {
      maxBytes: IMPORT_MAX_BYTES,
      maxRows: IMPORT_MAX_ROWS,
    });
    const rows = this.validRows(sheet);

    let next = await this.repo.nextSortOrder();
    const created = await this.repo.createAll(
      rows.map((dto) => ({
        question: dto.question,
        correctAnswer: dto.correctAnswer,
        sortOrder: dto.sortOrder ?? next++,
        isActive: dto.isActive ?? true,
      })),
    );

    await this.audit.record({
      ...actor,
      action: 'training_question.imported',
      entityType: 'TrainingQuestion',
      after: created.map((q) => q.id),
      reason: `${created.length} rows from ${file?.originalname ?? 'file'}`,
    });

    return { imported: created.length, rows: created.map(toAdminTrainingQuestion) };
  }

  /** Every row through the create rules, or a 400 naming each row and field. */
  private validRows(
    sheet: { row: number; cells: Record<string, string> }[],
  ): SaveTrainingQuestionDto[] {
    const missing = REQUIRED_HEADERS.filter((h) => !(h in sheet[0].cells));
    if (missing.length) {
      throw rowErrors(
        missing.map((h) => ({
          row: 1,
          field: FIELD_BY_HEADER[h],
          message: `Missing column "${h}"`,
        })),
      );
    }

    const errors: RowError[] = [];
    const rows = sheet.map(({ row, cells }) => {
      const dto = plainToInstance(SaveTrainingQuestionDto, rowToPlain(cells));
      for (const e of validateSync(dto, { whitelist: true })) {
        const message = Object.values(e.constraints ?? {})[0] ?? 'Invalid';
        errors.push({ row, field: e.property, message });
      }
      return dto;
    });
    if (errors.length) throw rowErrors(errors);
    return rows;
  }
}
