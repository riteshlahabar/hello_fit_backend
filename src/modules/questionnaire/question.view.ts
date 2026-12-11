import { formatDateTime } from '../../common/dates/format';
import type {
  QuestionAnswerType,
  QuestionStage,
} from '../../generated/prisma/enums';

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

/** What the app renders. No timestamps, no active flag — only active rows reach it. */
export function toAppQuestion(row: QuestionRow) {
  return {
    id: row.id,
    question: row.question,
    stage: row.stage,
    answerType: row.answerType,
    options: row.options,
    allowedExperienceOptions: row.allowedExperienceOptions,
    sortOrder: row.sortOrder,
  };
}

interface AnswerRow {
  questionId: string;
  questionText: string;
  answer: string;
  details: string | null;
  createdAt: Date;
}

/** A saved answer. MULTI_CHOICE is stored as JSON; `choices` hands it back as a list. */
export function toAnswerView(row: AnswerRow) {
  let choices: string[] | null = null;
  if (row.answer.startsWith('[')) {
    try {
      const parsed: unknown = JSON.parse(row.answer);
      if (Array.isArray(parsed)) choices = parsed.map(String);
    } catch {
      choices = null;
    }
  }

  return {
    questionId: row.questionId,
    questionText: row.questionText,
    answer: choices ? choices.join(', ') : row.answer,
    choices,
    details: row.details,
    createdAt: formatDateTime(row.createdAt),
  };
}
