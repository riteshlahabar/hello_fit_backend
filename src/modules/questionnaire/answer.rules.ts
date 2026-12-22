import type { QuestionAnswerType } from '../../generated/prisma/enums';
import { allowedExperienceFor } from './experience-tiers';

/** The fields of a `Question` row the answer check reads. */
export interface QuestionForAnswer {
  id: string;
  question: string;
  answerType: QuestionAnswerType;
  options: string[];
  allowedExperienceOptions: string[];
}

export interface AnswerInput {
  questionId: string;
  answer: string | string[];
  details?: string;
}

/** One row ready for `booking_question_answers`, text copied from the question. */
export interface PreparedAnswer {
  questionId: string;
  questionText: string;
  answer: string;
  details: string | null;
}

/** A per-field refusal, so a screen can put the message under the right input. */
export interface AnswerFieldError {
  field: string;
  questionId: string;
  message: string;
}

export interface AnswerCheck {
  rows: PreparedAnswer[];
  errors: AnswerFieldError[];
  /**
   * Experience options the trainer must hold, from the "Yes" answers —
   * `allowedExperienceFor`. `null` = unrestricted, `[]` = nobody qualifies.
   */
  allowedExperience: string[] | null;
}

const YES = 'Yes';
const NO = 'No';

/** `yes`, `YES`, ` Yes ` -> `Yes`. Anything else -> null. */
function yesNo(value: string | string[]): string | null {
  if (typeof value !== 'string') return null;
  const v = value.trim().toLowerCase();
  if (v === 'yes') return YES;
  if (v === 'no') return NO;
  return null;
}

/** The choices of a stored MULTI_CHOICE answer; null when it is plain text. */
export function readChoices(stored: string): string[] | null {
  if (!stored.startsWith('[')) return null;
  try {
    const parsed: unknown = JSON.parse(stored);
    return Array.isArray(parsed) ? parsed.map(String) : null;
  } catch {
    return null;
  }
}

/**
 * Checks one answer against its question. Returns the stored form or a message.
 * MULTI_CHOICE is stored as a JSON array, so a choice holding a comma survives.
 */
export function prepareOne(
  q: QuestionForAnswer,
  input: AnswerInput,
): { answer: string; details: string | null } | { error: string; onDetails?: true } {
  const details = input.details?.trim() || null;

  switch (q.answerType) {
    case 'YES_NO': {
      const answer = yesNo(input.answer);
      return answer ? { answer, details: null } : { error: 'Please answer Yes or No' };
    }
    case 'YES_NO_DETAILS': {
      const answer = yesNo(input.answer);
      if (!answer) return { error: 'Please answer Yes or No' };
      if (answer === YES && !details) {
        return { error: 'Please describe, since you answered Yes', onDetails: true };
      }
      return { answer, details: answer === YES ? details : null };
    }
    case 'TEXT': {
      const text = typeof input.answer === 'string' ? input.answer.trim() : '';
      return text ? { answer: text, details: null } : { error: 'This answer is required' };
    }
    case 'MULTI_CHOICE': {
      const picked = Array.isArray(input.answer) ? input.answer : [input.answer];
      if (picked.length === 0 || picked.some((p) => !p.trim())) {
        return { error: 'Please choose at least one option' };
      }
      if (new Set(picked).size !== picked.length) {
        return { error: 'An option is chosen more than once' };
      }
      const unknown = picked.find((p) => !q.options.includes(p));
      if (unknown !== undefined) return { error: `"${unknown}" is not one of the options` };
      return { answer: JSON.stringify(picked), details: null };
    }
  }
}

/**
 * The whole check for one stage: every active question of the stage answered
 * once, nothing answered that is not on the list, every value fitting its type.
 * Pure — the caller passes the active questions of the stage it is checking.
 */
export function checkAnswers(
  questions: QuestionForAnswer[],
  answers: AnswerInput[],
): AnswerCheck {
  const byId = new Map(questions.map((q) => [q.id, q]));
  const seen = new Set<string>();
  const errors: AnswerFieldError[] = [];
  const rows: PreparedAnswer[] = [];
  const yes: QuestionForAnswer[] = [];

  answers.forEach((input, index) => {
    const at = `answers[${index}]`;
    const q = byId.get(input.questionId);

    if (!q) {
      errors.push({
        field: `${at}.questionId`,
        questionId: input.questionId,
        message: 'This question is not part of this questionnaire',
      });
      return;
    }
    if (seen.has(q.id)) {
      errors.push({ field: `${at}.questionId`, questionId: q.id, message: 'This question is answered twice' });
      return;
    }
    seen.add(q.id);

    const result = prepareOne(q, input);
    if ('error' in result) {
      errors.push({
        field: `${at}.${result.onDetails ? 'details' : 'answer'}`,
        questionId: q.id,
        message: result.error,
      });
      return;
    }

    if (result.answer === YES) yes.push(q);
    rows.push({ questionId: q.id, questionText: q.question, ...result });
  });

  for (const q of questions) {
    if (!seen.has(q.id)) {
      errors.push({
        field: `questions.${q.id}`,
        questionId: q.id,
        message: `Please answer: ${q.question}`,
      });
    }
  }

  return { rows, errors, allowedExperience: allowedExperienceFor(yes) };
}
