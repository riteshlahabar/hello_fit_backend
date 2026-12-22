import {
  prepareOne,
  readChoices,
  type QuestionForAnswer,
} from './answer.rules';

/** The fields of a saved answer the check reads. */
export interface SavedAnswer {
  questionId: string;
  answer: string;
  details: string | null;
  createdAt: Date;
}

/** A question as it stands today, with when it was last edited. */
export type QuestionToday = QuestionForAnswer & { updatedAt: Date };

/**
 * The saved answers that still fit today's questions, by question id — what
 * the form opens with when the customer books again (client, 22-12-2026).
 *
 * "Still fits" is the submit's own rule run on the saved row: it must be
 * accepted as it is and come out unchanged. That drops an answer whose
 * question changed type, or whose choice was removed. One missing choice drops
 * the whole answer: a health list with an item quietly gone looks complete,
 * a blank one has to be answered. Pure.
 */
export function answersThatStillFit(
  questions: QuestionToday[],
  saved: SavedAnswer[],
): Map<string, SavedAnswer> {
  const byId = new Map(questions.map((q) => [q.id, q]));
  return new Map(
    saved
      .filter((row) => {
        const q = byId.get(row.questionId);
        return q !== undefined && stillFits(q, row);
      })
      .map((row) => [row.questionId, row]),
  );
}

function stillFits(q: QuestionToday, row: SavedAnswer): boolean {
  // The row does not say which type it answered. "Yes"/"No" under a TEXT
  // question is either typed text or a former Yes/No question; only an edit
  // since then makes the second possible, so only then is it dropped.
  if (
    q.answerType === 'TEXT' &&
    (row.answer === 'Yes' || row.answer === 'No') &&
    q.updatedAt > row.createdAt
  ) {
    return false;
  }

  const again = prepareOne(q, {
    questionId: q.id,
    answer: readChoices(row.answer) ?? row.answer,
    details: row.details ?? undefined,
  });
  return (
    !('error' in again) &&
    again.answer === row.answer &&
    again.details === row.details
  );
}
