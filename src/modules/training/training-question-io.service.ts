import { Injectable } from '@nestjs/common';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import {
  assertImportable,
  planImport,
  sameText,
  spacedText,
} from '../../common/tabular/import-plan';
import type { TabularFormat } from '../../common/tabular/tabular-format';
import {
  readTable,
  rowErrors,
  type RowError,
  type UploadedSheet,
} from '../../common/tabular/tabular-reader';
import { writeTable, type TabularFile } from '../../common/tabular/tabular-writer';
import type { TrainingQuestion } from '../../generated/prisma/client';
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

interface TrainingRow {
  row: number;
  dto: SaveTrainingQuestionDto;
}

const planTraining = (rows: TrainingRow[], existing: TrainingQuestion[]) =>
  planImport(rows, existing, {
    field: 'question',
    rowKey: ({ dto }) => sameText(dto.question),
    existingKey: (q) => sameText(q.question),
    unchanged: (q, { dto }) =>
      spacedText(q.question) === spacedText(dto.question) &&
      q.correctAnswer === dto.correctAnswer &&
      (dto.sortOrder ?? q.sortOrder) === q.sortOrder &&
      (dto.isActive ?? q.isActive) === q.isActive,
  });

/**
 * Export and import over the shared `common/tabular` helper. Import is
 * all-or-nothing: one bad row writes nothing. A question already there, by its
 * text, is updated in place.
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

  /** `mayEdit`: whether the caller may also change questions already there. */
  async import(file: UploadedSheet | undefined, actor: AdminActor, mayEdit: boolean) {
    const sheet = await readTable(file, {
      maxBytes: IMPORT_MAX_BYTES,
      maxRows: IMPORT_MAX_ROWS,
    });
    const rows = this.validRows(sheet);

    let skipped = 0;
    let before: TrainingQuestion[] = [];
    const { added, updated } = await this.repo.importAll((existing) => {
      const plan = planTraining(rows, existing);
      assertImportable(plan, mayEdit);
      skipped = plan.skipped;
      before = plan.update.map((u) => u.existing);

      let next = Math.max(0, ...existing.map((q) => q.sortOrder)) + 1;
      return {
        add: plan.add.map(({ dto }) => ({
          question: dto.question,
          correctAnswer: dto.correctAnswer,
          sortOrder: dto.sortOrder ?? next++,
          isActive: dto.isActive ?? true,
        })),
        update: plan.update.map(({ existing: { id }, row: { dto } }) => ({
          id,
          data: {
            question: dto.question,
            correctAnswer: dto.correctAnswer,
            sortOrder: dto.sortOrder,
            isActive: dto.isActive,
          },
        })),
      };
    });

    await this.audit.record({
      ...actor,
      action: 'training_question.imported',
      entityType: 'TrainingQuestion',
      before,
      after: { added: added.map((q) => q.id), updated },
      reason: `${rows.length} rows from ${file?.originalname ?? 'file'}`,
    });

    return {
      imported: added.length + updated.length,
      added: added.length,
      updated: updated.length,
      skipped,
      rows: [...added, ...updated].map(toAdminTrainingQuestion),
    };
  }

  /** Every row through the create rules, or a 400 naming each row and field. */
  private validRows(
    sheet: { row: number; cells: Record<string, string> }[],
  ): TrainingRow[] {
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
      return { row, dto };
    });
    if (errors.length) throw rowErrors(errors);
    return rows;
  }
}
