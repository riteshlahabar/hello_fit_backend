import {
  answersThatStillFit,
  type QuestionToday,
  type SavedAnswer,
} from './previous-answer.rules';
import { toAppQuestion } from './question.view';

const ANSWERED = new Date('2026-12-10T10:00:00Z');
const BEFORE = new Date('2026-12-01T10:00:00Z');
const AFTER = new Date('2026-12-20T10:00:00Z');

const q = (
  answerType: QuestionToday['answerType'],
  extra: Partial<QuestionToday> = {},
): QuestionToday => ({
  id: 'q',
  question: 'Q?',
  answerType,
  options: [],
  allowedExperienceOptions: [],
  updatedAt: BEFORE,
  ...extra,
});

const saved = (answer: string, details: string | null = null): SavedAnswer => ({
  questionId: 'q',
  answer,
  details,
  createdAt: ANSWERED,
});

const fits = (question: QuestionToday, row: SavedAnswer) =>
  answersThatStillFit([question], [row]).get('q') === row;

describe('answersThatStillFit', () => {
  const options = ['Asthma', 'Back pain', 'None'];

  it('keeps an answer of every type, unchanged', () => {
    expect(fits(q('YES_NO'), saved('Yes'))).toBe(true);
    expect(fits(q('YES_NO_DETAILS'), saved('Yes', 'Knee'))).toBe(true);
    expect(fits(q('YES_NO_DETAILS'), saved('No'))).toBe(true);
    expect(fits(q('TEXT'), saved('Dr Rao'))).toBe(true);
    expect(fits(q('MULTI_CHOICE', { options }), saved('["Asthma","None"]'))).toBe(true);
  });

  it('drops an answer to a question no longer asked, and leaves a new one out', () => {
    expect(answersThatStillFit([], [saved('Yes')]).size).toBe(0);
    expect(answersThatStillFit([q('YES_NO')], []).size).toBe(0);
  });

  it('drops the whole answer when one of its choices is gone', () => {
    const row = saved('["Asthma","Back pain"]');
    expect(fits(q('MULTI_CHOICE', { options: ['Asthma', 'None'] }), row)).toBe(false);
  });

  it('drops an answer whose question changed type', () => {
    expect(fits(q('YES_NO_DETAILS'), saved('Yes'))).toBe(false);
    expect(fits(q('YES_NO'), saved('Yes', 'Knee'))).toBe(false);
    expect(fits(q('YES_NO'), saved('Dr Rao'))).toBe(false);
    expect(fits(q('YES_NO'), saved('["Asthma"]'))).toBe(false);
    expect(fits(q('TEXT'), saved('["Asthma"]'))).toBe(false);
    expect(fits(q('MULTI_CHOICE', { options }), saved('Asthma'))).toBe(false);
  });

  it('reads Yes under a TEXT question as typed text unless the question was edited since', () => {
    expect(fits(q('TEXT'), saved('Yes'))).toBe(true);
    expect(fits(q('TEXT', { updatedAt: AFTER }), saved('Yes'))).toBe(false);
    expect(fits(q('TEXT', { updatedAt: AFTER }), saved('Dr Rao'))).toBe(true);
  });
});

describe('toAppQuestion', () => {
  const row = {
    ...q('MULTI_CHOICE'),
    stage: 'AFTER_BOOKING' as const,
    sortOrder: 1,
    isActive: true,
    createdAt: BEFORE,
  };

  it('carries the previous answer as saved answers are shown, or null', () => {
    expect(toAppQuestion(row).previousAnswer).toBeNull();
    expect(toAppQuestion(row, saved('["A, b","C"]')).previousAnswer).toEqual({
      answer: 'A, b, C',
      choices: ['A, b', 'C'],
      details: null,
    });
    expect(toAppQuestion(row, saved('Yes', 'Knee')).previousAnswer).toEqual({
      answer: 'Yes',
      choices: null,
      details: 'Knee',
    });
  });
});
