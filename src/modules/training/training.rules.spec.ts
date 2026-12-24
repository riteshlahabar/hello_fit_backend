import { markTraining } from './training.rules';

const active = [
  { id: 'a', correctAnswer: true },
  { id: 'b', correctAnswer: false },
];
const answer = (questionId: string, value: boolean) => ({
  questionId,
  answer: value,
});

describe('markTraining', () => {
  it('passes when every answer is right, in any order', () => {
    expect(markTraining(active, [answer('b', false), answer('a', true)])).toEqual([]);
  });

  it('names only the wrong ones', () => {
    expect(markTraining(active, [answer('a', true), answer('b', true)])).toEqual(['b']);
    expect(markTraining(active, [answer('a', false), answer('b', true)])).toEqual(['a', 'b']);
  });

  it.each([
    ['one is missing', [answer('a', true)]],
    ['one is unknown', [answer('a', true), answer('x', false)]],
    ['one is extra', [answer('a', true), answer('b', false), answer('x', true)]],
    ['one is repeated', [answer('a', true), answer('a', true)]],
  ])('refuses the set when %s', (_label, answers) => {
    expect(markTraining(active, answers)).toBeNull();
  });

  it('never passes an empty list', () => {
    expect(markTraining([], [])).toBeNull();
  });
});
