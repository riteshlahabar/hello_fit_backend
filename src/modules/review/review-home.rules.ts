import type { Prisma } from '../../generated/prisma/client';
import type { ReviewDirection, ReviewState } from '../../generated/prisma/enums';

/** What decides whether a review may be on the website home page. */
export interface HomeCandidate {
  direction: ReviewDirection;
  state: ReviewState;
  comment: string | null;
  /** Reports still waiting for an admin's decision. */
  openReports: number;
}

const STATE_REASON: Record<Exclude<ReviewState, 'PUBLISHED'>, string> = {
  PENDING: 'Not published yet',
  SUBMITTED: 'Not published yet',
  FLAGGED: 'Flagged: approve it in Moderate first',
  HIDDEN: 'This review is hidden',
  EXPIRED: 'This review was never published',
};

/** Why this review cannot be on the home page, or null when it can. */
export function homeBlockedReason(review: HomeCandidate): string | null {
  if (review.direction !== 'CUSTOMER_TO_INSTRUCTOR') {
    return 'Trainer reviews are internal';
  }
  if (review.state !== 'PUBLISHED') return STATE_REASON[review.state];
  if (review.openReports > 0) return 'Reported: decide it in Moderate first';
  if (!review.comment?.trim()) return 'No review text to show';
  return null;
}

/** The same rule for the database. Text is checked when the admin ticks. */
export const HOME_ELIGIBLE = {
  direction: 'CUSTOMER_TO_INSTRUCTOR',
  state: 'PUBLISHED',
  deletedAt: null,
  reports: { none: { state: 'OPEN' } },
} satisfies Prisma.ReviewWhereInput;

/** Ticked by an admin and still allowed: what the website shows. */
export const ON_HOME_PAGE = {
  ...HOME_ELIGIBLE,
  homeApprovedAt: { not: null },
} satisfies Prisma.ReviewWhereInput;

/** Takes a review off the home page: hiding it, or the customer editing it. */
export const OFF_HOME_PAGE = {
  homeApprovedAt: null,
  homeApprovedById: null,
} as const;

/**
 * The first name only: the surname never leaves the API. A blank name, or one
 * that holds a mobile or an email, is not printed at all.
 */
export function publicFirstName(name: string | null | undefined): string {
  const first = (name ?? '').trim().split(/\s+/)[0] ?? '';
  const isName = /\p{L}/u.test(first) && !/[\d@]/.test(first);
  return isName ? first : 'HelloFit customer';
}
