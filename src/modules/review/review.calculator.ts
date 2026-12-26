/**
 * Review publishing, aggregation and trust-scoring rules (spec 4). Pure, so
 * the double-blind logic can be tested without a database — getting this
 * wrong leaks one side's review to the other before they have written theirs.
 *
 * This file is the one door to it. The rules are in
 * `review-publishing.rules.ts` and `review-scoring.rules.ts`.
 */
export {
  autoFlagReasons,
  canEdit,
  decidePublishing,
  type FlagReason,
  type PublishDecision,
  type ReviewSide,
  type ReviewStateName,
} from './review-publishing.rules';
export {
  NEUTRAL_TRUST_SCORE,
  clampTrustScore,
  computeAggregate,
  needsLowRatingAlert,
  trustBandFor,
  trustDeltaFor,
  trustMoveFor,
  type AggregateInput,
  type AggregateResult,
  type TrustBandName,
} from './review-scoring.rules';
