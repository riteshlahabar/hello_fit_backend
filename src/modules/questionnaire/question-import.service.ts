import { Injectable } from '@nestjs/common';
import { assertImportable } from '../../common/tabular/import-plan';
import {
  readTable,
  rowErrors,
  type UploadedSheet,
} from '../../common/tabular/tabular-reader';
import { writeTable, type TabularFile } from '../../common/tabular/tabular-writer';
import type { TabularFormat } from '../../common/tabular/tabular-format';
import { AuditService } from '../audit/audit.service';
import type { Question } from '../../generated/prisma/client';
import type { AdminActor } from './admin-question.service';
import { validRows } from './question-import.rows';
import {
  mergedErrors,
  nextOrders,
  planQuestions,
  questionChanges,
} from './question-import.rules';
import { QuestionRepository } from './question.repository';
import { QUESTION_COLUMNS } from './question-tabular';
import { toAdminQuestion } from './question.view';
import type { ListQuestionsQueryDto } from './dto/question.dto';

/** Transport cap and service cap agree — the controller's Multer limit reads this. */
export const IMPORT_MAX_BYTES = 2 * 1024 * 1024;
const IMPORT_MAX_ROWS = 500;
const EXPORT_MAX_ROWS = 5000;

/**
 * Export and import of the questionnaire, over the shared `common/tabular`
 * helper. Import is all-or-nothing: every row is checked with the create
 * rules first, and one bad row writes nothing. A question that is already
 * there is updated in place, so the answers given to it stay with it.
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

  /** `mayEdit`: whether the caller may also change questions already there. */
  async import(file: UploadedSheet | undefined, actor: AdminActor, mayEdit: boolean) {
    const sheet = await readTable(file, { maxBytes: IMPORT_MAX_BYTES, maxRows: IMPORT_MAX_ROWS });
    const rows = validRows(sheet);

    let skipped = 0;
    let before: Question[] = [];
    const { added, updated } = await this.repo.importAll((existing) => {
      const plan = planQuestions(rows, existing);
      assertImportable(plan, mayEdit);
      const errors = mergedErrors(plan.update);
      if (errors.length) throw rowErrors(errors);
      skipped = plan.skipped;
      before = plan.update.map((u) => u.existing);

      const next = nextOrders(existing);
      return {
        add: plan.add.map(({ row: _row, ...q }) => ({
          ...q,
          allowedExperienceOptions: q.allowedExperienceOptions ?? [],
          sortOrder: q.sortOrder ?? next[q.stage]++,
          isActive: q.isActive ?? true,
        })),
        update: plan.update.map((u) => ({
          id: u.existing.id,
          data: questionChanges(u.existing, u.row),
        })),
      };
    });

    await this.audit.record({
      adminUserId: actor.adminUserId,
      action: 'question.imported',
      entityType: 'Question',
      before,
      after: { added: added.map((q) => q.id), updated },
      reason: `${rows.length} rows from ${file?.originalname ?? 'file'}`,
      ipAddress: actor.ipAddress,
      requestId: actor.requestId,
    });

    return {
      imported: added.length + updated.length,
      added: added.length,
      updated: updated.length,
      skipped,
      rows: [...added, ...updated].map(toAdminQuestion),
    };
  }
}
