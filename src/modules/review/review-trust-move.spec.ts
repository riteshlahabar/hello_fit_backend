import { trustMoveFor } from './review-scoring.rules';

describe('trustMoveFor', () => {
  const first = { score: 0, hasHistory: false, alreadyMoved: null };

  it('starts a customer with no history at the neutral 50', () => {
    expect(trustMoveFor({ ...first, rating: 5 })).toEqual({ delta: 6, next: 56 });
  });

  it('goes on from an earned 0, not from 50', () => {
    expect(
      trustMoveFor({ ...first, hasHistory: true, rating: 5 }),
    ).toEqual({ delta: 6, next: 6 });
  });

  it('records a first 3-star review though it moves nothing', () => {
    expect(trustMoveFor({ ...first, rating: 3 })).toEqual({ delta: 0, next: 50 });
  });

  it('does nothing when the same review is published again', () => {
    expect(
      trustMoveFor({ score: 56, hasHistory: true, alreadyMoved: 6, rating: 5 }),
    ).toBeNull();
    expect(
      trustMoveFor({ score: 50, hasHistory: true, alreadyMoved: 0, rating: 3 }),
    ).toBeNull();
  });

  it('moves only the difference when its rating was edited', () => {
    expect(
      trustMoveFor({ score: 56, hasHistory: true, alreadyMoved: 6, rating: 1 }),
    ).toEqual({ delta: -18, next: 38 });
  });

  it('stays between 0 and 100', () => {
    const seen = { hasHistory: true, alreadyMoved: null };
    expect(trustMoveFor({ ...seen, score: 4, rating: 1 })?.next).toBe(0);
    expect(trustMoveFor({ ...seen, score: 98, rating: 5 })?.next).toBe(100);
  });
});
