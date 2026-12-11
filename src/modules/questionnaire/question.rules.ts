import type {
  QuestionAnswerType,
  QuestionStage,
} from '../../generated/prisma/enums';

export interface QuestionFieldError {
  field: 'options' | 'allowedExperienceOptions';
  message: string;
}

/** The fields of a question the cross-field rules read — the merged result on update. */
export interface QuestionShape {
  stage: QuestionStage;
  answerType: QuestionAnswerType;
  options?: string[];
  allowedExperienceOptions: string[];
}

/** Only a Yes can restrict, and only before the trainer list is shown. */
const RESTRICTABLE: QuestionAnswerType[] = ['YES_NO', 'YES_NO_DETAILS'];

/**
 * The options-vs-type rule: a MULTI_CHOICE needs at least two options, and
 * every other type carries none (an option on a Yes/No question would be
 * shown by nobody). Returns the options to store, `[]` for a non-choice type.
 */
export function checkOptions(
  answerType: QuestionAnswerType,
  options: string[] | undefined,
): { options: string[] } | { error: QuestionFieldError } {
  const list = (options ?? []).map((o) => o.trim());

  if (answerType === 'MULTI_CHOICE') {
    if (list.length < 2) {
      return {
        error: {
          field: 'options',
          message: 'A multiple-choice question needs at least 2 options',
        },
      };
    }
    if (new Set(list).size !== list.length) {
      return { error: { field: 'options', message: 'options must not repeat a choice' } };
    }
    return { options: list };
  }

  if (list.length > 0) {
    return {
      error: { field: 'options', message: 'Only a multiple-choice question takes options' },
    };
  }

  return { options: [] };
}

/**
 * Every cross-field rule on one question, used by create, update and import
 * alike. A non-empty `allowedExperienceOptions` narrows the trainer list on
 * a "Yes", so it only means something on a BEFORE_TRAINER Yes/No question. Pure, unit-tested.
 */
export function checkQuestion(
  q: QuestionShape,
): { options: string[] } | { error: QuestionFieldError } {
  if (q.allowedExperienceOptions.length > 0) {
    if (q.stage !== 'BEFORE_TRAINER') {
      return {
        error: {
          field: 'allowedExperienceOptions',
          message: 'Only a before-trainer question can restrict trainers',
        },
      };
    }
    if (!RESTRICTABLE.includes(q.answerType)) {
      return {
        error: {
          field: 'allowedExperienceOptions',
          message: 'Only a Yes/No question can restrict trainers',
        },
      };
    }
  }
  return checkOptions(q.answerType, q.options);
}
