import { DEFAULT_SETTINGS } from '../settings/settings.defaults';
import {
  clampTrustScore,
  computeAggregate,
  needsLowRatingAlert,
  trustBandFor,
  trustDeltaFor,
} from './review-scoring.rules';

const policy = DEFAULT_SETTINGS.review;

describe('computeAggregate', () => {
  it('returns a zeroed aggregate for no reviews', () => {
    const result = computeAggregate([]);

    expect(result).toMatchObject({ ratingAvg: 0, ratingCount: 0 });
    expect(result.distribution).toEqual({
      '1': 0,
      '2': 0,
      '3': 0,
      '4': 0,
      '5': 0,
    });
  });

  it('averages the overall rating', () => {
    const result = computeAggregate([
      { overallRating: 5 },
      { overallRating: 4 },
      { overallRating: 3 },
    ]);

    expect(result.ratingAvg).toBe(4);
    expect(result.ratingCount).toBe(3);
  });

  it('rounds to two decimals rather than carrying float noise', () => {
    const result = computeAggregate([
      { overallRating: 5 },
      { overallRating: 4 },
      { overallRating: 4 },
    ]);

    expect(result.ratingAvg).toBe(4.33);
  });

  it('builds the star distribution', () => {
    const result = computeAggregate([
      { overallRating: 5 },
      { overallRating: 5 },
      { overallRating: 2 },
    ]);

    expect(result.distribution['5']).toBe(2);
    expect(result.distribution['2']).toBe(1);
    expect(result.distribution['4']).toBe(0);
  });

  it('averages each criterion independently', () => {
    const result = computeAggregate([
      {
        overallRating: 5,
        criteriaScores: [
          { slug: 'punctuality', score: 5 },
          { slug: 'knowledge', score: 4 },
        ],
      },
      {
        overallRating: 4,
        criteriaScores: [
          { slug: 'punctuality', score: 3 },
          { slug: 'knowledge', score: 4 },
        ],
      },
    ]);

    expect(result.criteriaAverages).toEqual({
      punctuality: 4,
      knowledge: 4,
    });
  });

  it('copes with a criterion present on only some reviews', () => {
    const result = computeAggregate([
      { overallRating: 5, criteriaScores: [{ slug: 'cleanliness', score: 5 }] },
      { overallRating: 3 },
    ]);

    expect(result.criteriaAverages.cleanliness).toBe(5);
    expect(result.ratingCount).toBe(2);
  });
});

describe('trust scoring', () => {
  it('rewards a good visit and penalises a bad one asymmetrically', () => {
    expect(trustDeltaFor(5)).toBeGreaterThan(0);
    expect(trustDeltaFor(3)).toBe(0);
    expect(trustDeltaFor(1)).toBeLessThan(trustDeltaFor(2));
  });

  it('clamps the score to 0..100', () => {
    expect(clampTrustScore(150)).toBe(100);
    expect(clampTrustScore(-20)).toBe(0);
    expect(clampTrustScore(56.789)).toBe(56.79);
  });

  it('shows NEW until there is enough history to mean anything', () => {
    expect(trustBandFor(100, 0)).toBe('NEW');
    expect(trustBandFor(10, 2)).toBe('NEW');
  });

  it('bands an established customer by score', () => {
    expect(trustBandFor(80, 10)).toBe('GOOD');
    expect(trustBandFor(45, 10)).toBe('CAUTION');
    expect(trustBandFor(20, 10)).toBe('RESTRICTED');
  });

  it('puts the band boundaries where the thresholds say', () => {
    expect(trustBandFor(60, 5)).toBe('GOOD');
    expect(trustBandFor(59.99, 5)).toBe('CAUTION');
    expect(trustBandFor(35, 5)).toBe('CAUTION');
    expect(trustBandFor(34.99, 5)).toBe('RESTRICTED');
  });
});

describe('needsLowRatingAlert', () => {
  const now = new Date('2026-11-30T00:00:00Z');
  const daysAgo = (days: number) =>
    new Date(now.getTime() - days * 86_400_000);

  it('alerts on two low ratings inside the window', () => {
    expect(
      needsLowRatingAlert(
        [
          { rating: 2, at: daysAgo(3) },
          { rating: 1, at: daysAgo(20) },
        ],
        now,
        policy,
      ),
    ).toBe(true);
  });

  it('does not alert on one low rating', () => {
    expect(
      needsLowRatingAlert([{ rating: 2, at: daysAgo(3) }], now, policy),
    ).toBe(false);
  });

  it('ignores low ratings older than the window', () => {
    expect(
      needsLowRatingAlert(
        [
          { rating: 2, at: daysAgo(3) },
          { rating: 1, at: daysAgo(90) },
        ],
        now,
        policy,
      ),
    ).toBe(false);
  });

  it('does not count ratings at or above the threshold', () => {
    expect(
      needsLowRatingAlert(
        [
          { rating: 3, at: daysAgo(1) },
          { rating: 4, at: daysAgo(2) },
        ],
        now,
        policy,
      ),
    ).toBe(false);
  });
});
