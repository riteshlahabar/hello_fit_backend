import type { ReviewPolicy } from '../settings/settings.defaults';

export interface AggregateInput {
  overallRating: number;
  criteriaScores?: Array<{ slug: string; score: number }>;
}

export interface AggregateResult {
  ratingAvg: number;
  ratingCount: number;
  criteriaAverages: Record<string, number>;
  distribution: Record<string, number>;
}

/**
 * Recomputes an aggregate from the published reviews. Recomputed in full
 * rather than adjusted incrementally: hiding a review has to remove its
 * contribution exactly, and a running average cannot do that reliably.
 */
export function computeAggregate(
  reviews: AggregateInput[],
): AggregateResult {
  const distribution: Record<string, number> = {
    '1': 0,
    '2': 0,
    '3': 0,
    '4': 0,
    '5': 0,
  };

  if (reviews.length === 0) {
    return {
      ratingAvg: 0,
      ratingCount: 0,
      criteriaAverages: {},
      distribution,
    };
  }

  let total = 0;
  const criteriaTotals = new Map<string, { sum: number; count: number }>();

  for (const review of reviews) {
    total += review.overallRating;

    const bucket = String(Math.min(5, Math.max(1, review.overallRating)));
    distribution[bucket] = (distribution[bucket] ?? 0) + 1;

    for (const score of review.criteriaScores ?? []) {
      const current = criteriaTotals.get(score.slug) ?? { sum: 0, count: 0 };
      criteriaTotals.set(score.slug, {
        sum: current.sum + score.score,
        count: current.count + 1,
      });
    }
  }

  const criteriaAverages: Record<string, number> = {};
  for (const [slug, { sum, count }] of criteriaTotals) {
    criteriaAverages[slug] = round2(sum / count);
  }

  return {
    ratingAvg: round2(total / reviews.length),
    ratingCount: reviews.length,
    criteriaAverages,
    distribution,
  };
}

export type TrustBandName = 'NEW' | 'GOOD' | 'CAUTION' | 'RESTRICTED';

/**
 * Trust score movement from a teacher's review of a customer (spec 4.6).
 * Starts at a neutral 50 and moves by rating: a 5-star visit gains more than
 * a 3-star one loses, so one bad day does not brand a customer.
 */
export function trustDeltaFor(rating: number): number {
  switch (rating) {
    case 5:
      return 6;
    case 4:
      return 3;
    case 3:
      return 0;
    case 2:
      return -6;
    default:
      return -12;
  }
}

export const NEUTRAL_TRUST_SCORE = 50;

/**
 * What a published review of a customer still has to do to their score. One
 * review counts once, at the rating it has now: published again after an edit,
 * only the difference from what it already moved is left. `null` is nothing.
 */
export function trustMoveFor(input: {
  score: number;
  /** Whether any review has moved this score: 0 is then earned, not unset. */
  hasHistory: boolean;
  /** The points this same review has moved so far, or null if it never has. */
  alreadyMoved: number | null;
  rating: number;
}): { delta: number; next: number } | null {
  const delta = round2(trustDeltaFor(input.rating) - (input.alreadyMoved ?? 0));
  if (input.alreadyMoved !== null && delta === 0) return null;

  // A customer with no history starts neutral, not at zero.
  const unset = input.score === 0 && !input.hasHistory;
  const base = unset ? NEUTRAL_TRUST_SCORE : input.score;

  return { delta, next: clampTrustScore(base + delta) };
}

export function clampTrustScore(score: number): number {
  return round2(Math.min(100, Math.max(0, score)));
}

/**
 * Band shown to teachers instead of the raw score or the confidential note
 * (spec 4.3). NEW until there is enough history to mean anything.
 */
export function trustBandFor(score: number, reviewCount: number): TrustBandName {
  if (reviewCount < 3) return 'NEW';
  if (score >= 60) return 'GOOD';
  if (score >= 35) return 'CAUTION';
  return 'RESTRICTED';
}

/**
 * Low-rating alert: below the threshold twice inside the window raises an ops
 * alert and mandatory counselling (spec 4.6).
 */
export function needsLowRatingAlert(
  recentRatings: Array<{ rating: number; at: Date }>,
  now: Date,
  policy: ReviewPolicy,
): boolean {
  const since = now.getTime() - policy.lowRatingWindowDays * 86_400_000;

  const lowCount = recentRatings.filter(
    (entry) =>
      entry.at.getTime() >= since && entry.rating < policy.lowRatingThreshold,
  ).length;

  return lowCount >= 2;
}

const round2 = (value: number): number => Math.round(value * 100) / 100;
