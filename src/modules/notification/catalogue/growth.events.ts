import {
  IN_APP,
  PUSH_SMS_EMAIL,
  type EventDefinition,
} from './event-definition';

/** The matrix rows for support, membership and campaigns. */
export const GROWTH_EVENTS = {
  // ------------------------------------------------------------ support
  /** The number and topic only: never the message or how to reach the sender. */
  'support.message_received': {
    description: 'A message was sent from the website Contact page',
    variables: ['number', 'topic'],
    admin: IN_APP,
  },

  // ------------------------------------------------------------ growth
  'membership.expiring': {
    description: 'Membership expiring, renewed or renewal failed',
    variables: ['planName', 'expiresOn', 'outcome'],
    customer: PUSH_SMS_EMAIL,
    admin: IN_APP,
  },
  'campaign.broadcast': {
    description: 'Coupon, offer or campaign — the only promotional event',
    promotional: true,
    variables: ['title', 'message', 'couponCode'],
    customer: ['PUSH', 'EMAIL'],
  },
} as const satisfies Record<string, EventDefinition>;
