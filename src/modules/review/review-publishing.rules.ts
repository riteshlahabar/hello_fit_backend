import type { ReviewPolicy } from '../settings/settings.defaults';

export type ReviewStateName =
  | 'PENDING'
  | 'SUBMITTED'
  | 'PUBLISHED'
  | 'FLAGGED'
  | 'HIDDEN'
  | 'EXPIRED';

export interface ReviewSide {
  state: ReviewStateName;
  submittedAt?: Date | null;
}

export type PublishDecision =
  | { publish: true; reason: 'BOTH_SUBMITTED' | 'WINDOW_CLOSED' }
  | { publish: false; reason: 'WAITING_FOR_COUNTERPARTY' | 'WINDOW_OPEN' | 'NOT_SUBMITTED' };

/**
 * Double-blind rule (spec 4.4): a review becomes visible when both sides have
 * submitted, or when the window closes — whichever comes first. Until then
 * neither side sees the other's.
 */
export function decidePublishing(
  input: {
    own: ReviewSide;
    counterparty: ReviewSide | null;
    sessionCompletedAt: Date;
    now: Date;
  },
  policy: ReviewPolicy,
): PublishDecision {
  if (input.own.state !== 'SUBMITTED') {
    return { publish: false, reason: 'NOT_SUBMITTED' };
  }

  const bothSubmitted =
    input.counterparty !== null &&
    (input.counterparty.state === 'SUBMITTED' ||
      input.counterparty.state === 'PUBLISHED');

  if (bothSubmitted) {
    return { publish: true, reason: 'BOTH_SUBMITTED' };
  }

  const windowClosesAt = new Date(
    input.sessionCompletedAt.getTime() + policy.windowDays * 86_400_000,
  );

  if (input.now >= windowClosesAt) {
    return { publish: true, reason: 'WINDOW_CLOSED' };
  }

  return {
    publish: false,
    reason: input.counterparty ? 'WAITING_FOR_COUNTERPARTY' : 'WINDOW_OPEN',
  };
}

/** Can the author still edit? 24 hours from submission by default. */
export function canEdit(
  review: { state: ReviewStateName; submittedAt?: Date | null },
  now: Date,
  policy: ReviewPolicy,
): boolean {
  if (review.state !== 'SUBMITTED' && review.state !== 'PUBLISHED') {
    return false;
  }
  if (!review.submittedAt) return false;

  return (
    now.getTime() - review.submittedAt.getTime() <
    policy.editLockHours * 3_600_000
  );
}

/** Words and patterns that send a review to moderation (spec 4.5). */
const ABUSE_WORDS = [
  'idiot',
  'stupid',
  'bastard',
  'bitch',
  'fraud',
  'scam',
  'bloody',
];

const PHONE_PATTERN = /(?:\+?\d[\d\s-]{8,}\d)/;
const LINK_PATTERN = /(https?:\/\/|www\.|\b[a-z0-9-]+\.(?:com|net|in|org)\b)/i;

export type FlagReason =
  | 'ABUSIVE_LANGUAGE'
  | 'CONTACT_DETAILS'
  | 'EXTERNAL_LINK'
  | 'LOW_RATING';

/**
 * Automatic flagging. A 1-star review is flagged not because it is wrong but
 * because the spec wants every one reviewed before it affects a livelihood.
 */
export function autoFlagReasons(
  review: { overallRating: number; comment?: string | null },
  policy: ReviewPolicy,
): FlagReason[] {
  const reasons: FlagReason[] = [];
  const comment = (review.comment ?? '').toLowerCase();

  if (ABUSE_WORDS.some((word) => comment.includes(word))) {
    reasons.push('ABUSIVE_LANGUAGE');
  }
  if (PHONE_PATTERN.test(comment)) {
    reasons.push('CONTACT_DETAILS');
  }
  if (LINK_PATTERN.test(comment)) {
    reasons.push('EXTERNAL_LINK');
  }
  if (review.overallRating <= policy.autoFlagAtOrBelow) {
    reasons.push('LOW_RATING');
  }

  return reasons;
}
