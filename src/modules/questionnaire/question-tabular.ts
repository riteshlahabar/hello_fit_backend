import type { TabularColumn } from '../../common/tabular/tabular-format';
import type { toAdminQuestion } from './question.view';

type AdminQuestion = ReturnType<typeof toAdminQuestion>;

/** Options travel in one cell, joined by this. Import splits on it. */
export const OPTION_SEPARATOR = ' | ';

const yesNo = (v: boolean) => (v ? 'Yes' : 'No');

/**
 * The export columns. The import reads the same headers back (case-blind),
 * so an exported file, edited and re-imported, round-trips. Created/Updated
 * are export-only, `dd-mm-yyyy HH:mm:ss` IST from the view.
 */
export const QUESTION_COLUMNS: TabularColumn<AdminQuestion>[] = [
  { header: 'Question', value: (q) => q.question },
  { header: 'Stage', value: (q) => q.stage },
  { header: 'Answer type', value: (q) => q.answerType },
  { header: 'Options', value: (q) => q.options.join(OPTION_SEPARATOR) },
  { header: 'Restricts trainers', value: (q) => yesNo(q.restrictsTrainers) },
  { header: 'Sort order', value: (q) => q.sortOrder },
  { header: 'Active', value: (q) => yesNo(q.isActive) },
  { header: 'Created', value: (q) => q.createdAt },
  { header: 'Updated', value: (q) => q.updatedAt },
];

/** Import cell -> DTO field. Anything not matching stays a string, so the DTO names it. */
function bool(text: string): boolean | string | undefined {
  const v = text.toLowerCase();
  if (v === '') return undefined;
  if (['yes', 'true', '1'].includes(v)) return true;
  if (['no', 'false', '0'].includes(v)) return false;
  return text;
}

function int(text: string): number | string | undefined {
  if (text === '') return undefined;
  return /^\d+$/.test(text) ? Number(text) : text;
}

/** Spreadsheet header (lower-cased) -> the `SaveQuestionDto` field it fills. */
export const IMPORT_FIELD_BY_HEADER: Record<string, string> = {
  question: 'question',
  stage: 'stage',
  'answer type': 'answerType',
  options: 'options',
  'restricts trainers': 'restrictsTrainers',
  'sort order': 'sortOrder',
  active: 'isActive',
};

/** One sheet row as a plain object for `plainToInstance(SaveQuestionDto, …)`. */
export function rowToPlain(cells: Record<string, string>): Record<string, unknown> {
  const options = cells['options'] ?? '';
  return {
    question: cells['question'] ?? '',
    stage: (cells['stage'] ?? '').toUpperCase(),
    answerType: (cells['answer type'] ?? '').toUpperCase().replace(/[\s/]+/g, '_'),
    options: options ? options.split('|').map((o) => o.trim()).filter(Boolean) : undefined,
    restrictsTrainers: bool(cells['restricts trainers'] ?? ''),
    sortOrder: int(cells['sort order'] ?? ''),
    isActive: bool(cells['active'] ?? ''),
  };
}
