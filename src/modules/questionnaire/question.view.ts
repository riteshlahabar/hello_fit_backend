import { formatDateTime } from '../../common/dates/format';
import type {
  QuestionAnswerType,
  QuestionStage,
} from '../../generated/prisma/enums';
import { readChoices } from './answer.rules';

interface QuestionRow {
  id: string;
  question: string;
  stage: QuestionStage;
  answerType: QuestionAnswerType;
  options: string[];
  allowedExperienceOptions: string[];
  sortOrder: number;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

/** The admin table row. Timestamps `dd-mm-yyyy HH:mm:ss` IST, per rule 4. */
export function toAdminQuestion(row: QuestionRow) {
  return {
    id: row.id,
    question: row.question,
    stage: row.stage,
    answerType: row.answerType,
    options: row.options,
    allowedExperienceOptions: row.allowedExperienceOptions,
    sortOrder: row.sortOrder,
    isActive: row.isActive,
    createdAt: formatDateTime(row.createdAt),
    updatedAt: formatDateTime(row.updatedAt),
  };
}

interface StoredAnswer {
  answer: string;
  details: string | null;
}

/** MULTI_CHOICE is stored as JSON; `choices` hands it back as a list. */
function toAnswerParts(row: StoredAnswer) {
  const choices = readChoices(row.answer);
  return {
    answer: choices ? choices.join(', ') : row.answer,
    choices,
    details: row.details,
  };
}

/**
 * What the app renders. No timestamps, no active flag — only active rows reach
 * it. `previousAnswer` is the customer's own last answer, null when there is
 * none to show.
 */
export function toAppQuestion(row: QuestionRow, previous?: StoredAnswer) {
  return {
    id: row.id,
    question: row.question,
    stage: row.stage,
    answerType: row.answerType,
    options: row.options,
    allowedExperienceOptions: row.allowedExperienceOptions,
    sortOrder: row.sortOrder,
    previousAnswer: previous ? toAnswerParts(previous) : null,
  };
}

interface AnswerRow extends StoredAnswer {
  questionId: string;
  questionText: string;
  createdAt: Date;
}

/** A saved answer. */
export function toAnswerView(row: AnswerRow) {
  return {
    questionId: row.questionId,
    questionText: row.questionText,
    ...toAnswerParts(row),
    createdAt: formatDateTime(row.createdAt),
  };
}
