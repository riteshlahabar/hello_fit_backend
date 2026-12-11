import { checkAnswers, type QuestionForAnswer } from './answer.rules';
import { checkOptions, checkQuestion } from './question.rules';

const P = 'PT_SP_1Y_PLUS';
const E = 'PT_SP_3Y_PLUS';

const q = (id: string, answerType: QuestionForAnswer['answerType'], extra: Partial<QuestionForAnswer> = {}): QuestionForAnswer => ({
  id,
  question: `Question ${id}?`,
  answerType,
  options: [],
  allowedExperienceOptions: [],
  ...extra,
});

describe('checkAnswers', () => {
  const set = [
    q('a', 'YES_NO', { allowedExperienceOptions: [P, E] }),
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
    expect(r.allowedExperience).toBeNull();
    expect(r.rows.map((x) => x.answer)).toEqual(['No', 'No', 'Dr Rao', '["X, with comma","Y"]']);
    expect(r.rows[1].details).toBeNull();
    expect(r.rows[0].questionText).toBe('Question a?');
  });

  it('returns the allowed list on Yes to a restricting question', () => {
    const r = checkAnswers(set, [{ ...good[0], answer: 'YES' }, ...good.slice(1)]);
    expect(r.allowedExperience).toEqual([P, E]);
  });

  it('intersects the lists of several Yes answers; Yes to a non-restricting one adds nothing', () => {
    const two = [...set, q('e', 'YES_NO', { allowedExperienceOptions: [E, 'PT_2Y_PLUS'] })];
    const yes = [{ ...good[0], answer: 'Yes' }, { ...good[1], answer: 'Yes', details: 'x' }, ...good.slice(2)];
    expect(checkAnswers(two, [...yes, { questionId: 'e', answer: 'Yes' }]).allowedExperience).toEqual([E]);
    expect(checkAnswers(two, [...yes, { questionId: 'e', answer: 'No' }]).allowedExperience).toEqual([P, E]);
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
  it('lets only a BEFORE_TRAINER Yes/No question carry allowed tiers', () => {
    const tiers = [P, E];
    expect(checkQuestion({ stage: 'BEFORE_TRAINER', answerType: 'YES_NO_DETAILS', allowedExperienceOptions: tiers })).toEqual({ options: [] });
    const late = checkQuestion({ stage: 'AFTER_BOOKING', answerType: 'YES_NO', allowedExperienceOptions: tiers });
    expect('error' in late && late.error.field).toBe('allowedExperienceOptions');
    const text = checkQuestion({ stage: 'BEFORE_TRAINER', answerType: 'TEXT', allowedExperienceOptions: tiers });
    expect('error' in text && text.error.field).toBe('allowedExperienceOptions');
    expect(checkQuestion({ stage: 'AFTER_BOOKING', answerType: 'TEXT', allowedExperienceOptions: [] })).toEqual({ options: [] });
  });
});
