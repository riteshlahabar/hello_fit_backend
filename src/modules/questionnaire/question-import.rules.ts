import { planImport, sameText, spacedText } from '../../common/tabular/import-plan';
import type { RowError } from '../../common/tabular/tabular-reader';
import type { Question } from '../../generated/prisma/client';
import type { QuestionStage } from '../../generated/prisma/enums';
import type { SaveQuestionDto } from './dto/question.dto';
import { splitOptions } from './question-tabular';
import { checkQuestion } from './question.rules';

/** One checked file row. A value the file does not carry is undefined. */
export interface ImportedQuestion {
  row: number;
  question: string;
  stage: SaveQuestionDto['stage'];
  answerType: SaveQuestionDto['answerType'];
  options: string[];
  allowedExperienceOptions?: string[];
  sortOrder?: number;
  isActive?: boolean;
}

const list = (values: string[]) => JSON.stringify(values);

/** An option holding "|" is split by the file, so both sides are split alike. */
const sameOptions = (stored: Question, row: ImportedQuestion) =>
  list(splitOptions(stored.options.join('|'))) === list(row.options);

const sameTiers = (stored: Question, row: ImportedQuestion) =>
  row.allowedExperienceOptions === undefined ||
  list([...stored.allowedExperienceOptions].sort()) ===
    list([...row.allowedExperienceOptions].sort());

const same = <T>(stored: T, sent: T | undefined) =>
  sent === undefined || sent === stored;

/**
 * A question is the same one when its stage and its text match, whatever the
 * case or spacing. An edited text is therefore a new question.
 */
export const planQuestions = (rows: ImportedQuestion[], existing: Question[]) =>
  planImport(rows, existing, {
    field: 'question',
    rowKey: (r) => `${r.stage}:${sameText(r.question)}`,
    existingKey: (e) => `${e.stage}:${sameText(e.question)}`,
    unchanged: (e, r) =>
      spacedText(e.question) === spacedText(r.question) &&
      e.answerType === r.answerType &&
      sameOptions(e, r) &&
      sameTiers(e, r) &&
      same(e.sortOrder, r.sortOrder) &&
      same(e.isActive, r.isActive),
  });

/**
 * A file without a "Tiers shown" column keeps the stored tiers, so the row is
 * checked again with them: tiers fit a before-trainer Yes/No question only.
 */
export function mergedErrors(
  update: { existing: Question; row: ImportedQuestion }[],
): RowError[] {
  return update.flatMap(({ existing, row }) => {
    const checked = checkQuestion({
      ...row,
      allowedExperienceOptions:
        row.allowedExperienceOptions ?? existing.allowedExperienceOptions,
    });
    return 'error' in checked ? [{ row: row.row, ...checked.error }] : [];
  });
}

/** Only what the file changes, so an unchanged option keeps its exact text. */
export const questionChanges = (stored: Question, row: ImportedQuestion) => ({
  question:
    spacedText(stored.question) === spacedText(row.question)
      ? undefined
      : row.question,
  answerType: row.answerType,
  options: sameOptions(stored, row) ? undefined : row.options,
  allowedExperienceOptions: row.allowedExperienceOptions,
  sortOrder: row.sortOrder,
  isActive: row.isActive,
});

/** The free position after the last question of each stage. */
export function nextOrders(existing: Question[]): Record<QuestionStage, number> {
  const next = { BEFORE_TRAINER: 1, AFTER_BOOKING: 1 };
  for (const q of existing) {
    next[q.stage] = Math.max(next[q.stage], q.sortOrder + 1);
  }
  return next;
}
