import { checkAnswers, type QuestionForAnswer } from './answer.rules';
import { checkOptions, checkQuestion } from './question.rules';

const q = (id: string, answerType: QuestionForAnswer['answerType'], extra: Partial<QuestionForAnswer> = {}): QuestionForAnswer => ({
  id,
  question: `Question ${id}?`,
  answerType,
  options: [],
  restrictsTrainers: false,
  ...extra,
});

describe('checkAnswers', () => {
  const set = [
    q('a', 'YES_NO', { restrictsTrainers: true }),
    q('b', 'YES_NO_DETAILS'),
    q('c', 'TEXT'),
    q('d', 'MULTI_CHOICE', { options: ['X, with comma', 'Y', 'None'] }),
  ];
  const good = [
    { questionId: 'a', answer: 'no' },
    { questionId: 'b', answer: 'No', details: 'ignored' },
    { questionId: 'c', answer: '  Dr Rao  ' },
    { questionId: 'd', answer: ['X, with comma', 'Y'] },
  ];

  it('accepts a complete set and normalises the values', () => {
    const r = checkAnswers(set, good);
    expect(r.errors).toEqual([]);
    expect(r.restricted).toBe(false);
    expect(r.rows.map((x) => x.answer)).toEqual(['No', 'No', 'Dr Rao', '["X, with comma","Y"]']);
    expect(r.rows[1].details).toBeNull();
    expect(r.rows[0].questionText).toBe('Question a?');
  });

  it('flags restricted on Yes to a restricting question', () => {
    const r = checkAnswers(set, [{ ...good[0], answer: 'YES' }, ...good.slice(1)]);
    expect(r.restricted).toBe(true);
  });

  it('names every missing question', () => {
    const r = checkAnswers(set, good.slice(0, 2));
    expect(r.errors.map((e) => e.field)).toEqual(['questions.c', 'questions.d']);
  });

  it('refuses a bad Yes/No, missing details on Yes, empty text', () => {
    const r = checkAnswers(set, [
      { questionId: 'a', answer: 'maybe' },
      { questionId: 'b', answer: 'Yes' },
      { questionId: 'c', answer: '  ' },
      good[3],
    ]);
    expect(r.errors.map((e) => e.field)).toEqual([
      'answers[0].answer',
      'answers[1].details',
      'answers[2].answer',
    ]);
  });

  it('refuses an unknown choice, an unknown question and a repeat', () => {
    const r = checkAnswers(set, [
      ...good.slice(0, 3),
      { questionId: 'd', answer: ['Z'] },
      { questionId: 'zz', answer: 'x' },
      { questionId: 'a', answer: 'No' },
    ]);
    expect(r.errors.map((e) => e.field)).toEqual([
      'answers[3].answer',
      'answers[4].questionId',
      'answers[5].questionId',
    ]);
  });
});

describe('checkOptions', () => {
  it('needs 2+ options on MULTI_CHOICE', () => {
    expect(checkOptions('MULTI_CHOICE', ['one'])).toHaveProperty('error');
    expect(checkOptions('MULTI_CHOICE', [' a ', 'b'])).toEqual({ options: ['a', 'b'] });
  });

  it('refuses options on any other type, and stores [] when none', () => {
    expect(checkOptions('YES_NO', ['a'])).toHaveProperty('error');
    expect(checkOptions('TEXT', undefined)).toEqual({ options: [] });
  });
});

describe('checkQuestion', () => {
  it('lets only a BEFORE_TRAINER Yes/No question restrict trainers', () => {
    expect(checkQuestion({ stage: 'BEFORE_TRAINER', answerType: 'YES_NO_DETAILS', restrictsTrainers: true })).toEqual({ options: [] });
    const late = checkQuestion({ stage: 'AFTER_BOOKING', answerType: 'YES_NO', restrictsTrainers: true });
    expect('error' in late && late.error.field).toBe('restrictsTrainers');
    const text = checkQuestion({ stage: 'BEFORE_TRAINER', answerType: 'TEXT', restrictsTrainers: true });
    expect('error' in text && text.error.field).toBe('restrictsTrainers');
  });
});
