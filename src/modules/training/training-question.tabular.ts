import { formatDateTime } from '../../common/dates/format';
import type { TabularColumn } from '../../common/tabular/tabular-format';

interface TrainingQuestionRow {
  id: string;
  question: string;
  correctAnswer: boolean;
  sortOrder: number;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

/** The admin table row. Never sent to the trainer app: it holds the answer. */
export function toAdminTrainingQuestion(row: TrainingQuestionRow) {
  return {
    id: row.id,
    question: row.question,
    correctAnswer: row.correctAnswer,
    sortOrder: row.sortOrder,
    isActive: row.isActive,
    createdAt: formatDateTime(row.createdAt),
    updatedAt: formatDateTime(row.updatedAt),
  };
}

type AdminRow = ReturnType<typeof toAdminTrainingQuestion>;

/** The import reads the same headers back, so an exported file round-trips. */
export const TRAINING_COLUMNS: TabularColumn<AdminRow>[] = [
  { header: 'Question', value: (q) => q.question },
  { header: 'Correct answer', value: (q) => (q.correctAnswer ? 'Yes' : 'No') },
  { header: 'Sort order', value: (q) => q.sortOrder },
  { header: 'Status', value: (q) => (q.isActive ? 'Active' : 'Inactive') },
  { header: 'Created', value: (q) => q.createdAt },
  { header: 'Updated', value: (q) => q.updatedAt },
];

export const REQUIRED_HEADERS = ['question', 'correct answer'];

/** Spreadsheet header (lower-cased) -> the DTO field it fills. */
export const FIELD_BY_HEADER: Record<string, string> = {
  question: 'question',
  'correct answer': 'correctAnswer',
};

const TRUE = ['yes', 'true', '1', 'active'];
const FALSE = ['no', 'false', '0', 'inactive'];

/** Anything unreadable stays text, so the DTO names the field. */
function bool(text = ''): boolean | string | undefined {
  const value = text.toLowerCase();
  if (value === '') return undefined;
  if (TRUE.includes(value)) return true;
  return FALSE.includes(value) ? false : text;
}

function int(text = ''): number | string | undefined {
  if (text === '') return undefined;
  return /^\d+$/.test(text) ? Number(text) : text;
}

/** One sheet row as a plain object for `SaveTrainingQuestionDto`. */
export function rowToPlain(cells: Record<string, string>): Record<string, unknown> {
  return {
    question: cells['question'] ?? '',
    correctAnswer: bool(cells['correct answer']),
    sortOrder: int(cells['sort order']),
    isActive: bool(cells['status']),
  };
}
