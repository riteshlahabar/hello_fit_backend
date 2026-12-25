import {
  IN_APP,
  PUSH,
  PUSH_IN_APP,
  type EventDefinition,
} from './event-definition';

/** The matrix rows for reviews. */
export const REVIEW_EVENTS = {
  // ------------------------------------------------------------ reviews
  'review.requested': {
    description: 'Both sides are asked for a review',
    variables: ['sessionDate', 'counterpartyName'],
    customer: PUSH_IN_APP,
    instructor: PUSH_IN_APP,
  },
  'review.published': {
    description: 'The double-blind window closed and reviews are visible',
    variables: ['sessionDate', 'rating'],
    customer: PUSH,
    instructor: PUSH,
  },
  'review.low_rating': {
    description: 'A rating below 3 stars was received',
    variables: ['rating', 'sessionDate', 'instructorName'],
    instructor: PUSH,
    admin: ['PUSH', 'EMAIL'],
  },
  'review.flagged': {
    description: 'A review was auto-flagged or reported',
    variables: ['reason'],
    customer: IN_APP,
    instructor: IN_APP,
    admin: PUSH_IN_APP,
  },
} as const satisfies Record<string, EventDefinition>;
