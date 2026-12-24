/** One answer the trainer sent. */
export interface TrainingAnswer {
  questionId: string;
  answer: boolean;
}

/** One active question as the server knows it. */
export interface TrainingKey {
  id: string;
  correctAnswer: boolean;
}

/**
 * Marks a submission. `null` means it does not hold exactly the active
 * questions: one was added, removed or switched off since the app loaded them.
 * Otherwise the ids answered wrongly, in the admin's order; empty is a pass.
 */
export function markTraining(
  active: TrainingKey[],
  answers: TrainingAnswer[],
): string[] | null {
  const given = new Map(answers.map((a) => [a.questionId, a.answer]));

  const same =
    active.length > 0 &&
    answers.length === active.length &&
    active.every((q) => given.has(q.id));
  if (!same) return null;

  return active
    .filter((q) => given.get(q.id) !== q.correctAnswer)
    .map((q) => q.id);
}
