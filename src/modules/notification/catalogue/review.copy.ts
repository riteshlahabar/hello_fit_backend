import type { CopyByEvent } from './copy';

/** What reviews say. */
export const REVIEW_COPY: CopyByEvent = {
  'review.requested': {
    CUSTOMER: {
      title: 'How was your session?',
      body: 'Rate {{counterpartyName}} for your {{sessionDate}} session.',
      deepLink: '/reviews/new',
    },
    INSTRUCTOR: {
      title: 'Rate your session',
      body: 'Share feedback on {{counterpartyName}} for {{sessionDate}}.',
      deepLink: '/instructor/reviews/new',
    },
  },
  'review.published': {
    CUSTOMER: {
      title: 'Review published',
      body: 'Your {{sessionDate}} review is now visible.',
      deepLink: '/reviews',
    },
    INSTRUCTOR: {
      title: 'New review',
      body: 'You received {{rating}} stars for {{sessionDate}}.',
      deepLink: '/instructor/reviews',
    },
  },
  'review.low_rating': {
    INSTRUCTOR: {
      title: 'Low rating received',
      body: '{{rating}} stars for your {{sessionDate}} session. Support may be in touch.',
      deepLink: '/instructor/reviews',
    },
    ADMIN: {
      title: 'Low rating',
      body: '{{instructorName}} received {{rating}} stars on {{sessionDate}}.',
      deepLink: '/admin/reviews',
    },
  },
  'review.flagged': {
    CUSTOMER: {
      title: 'Review under review',
      body: 'Your review is being checked. {{reason}}',
      deepLink: '/reviews',
    },
    INSTRUCTOR: {
      title: 'Review under review',
      body: 'A review on your profile is being checked. {{reason}}',
      deepLink: '/instructor/reviews',
    },
    ADMIN: {
      title: 'Review flagged',
      body: '{{reason}}',
      deepLink: '/admin/reviews/moderation',
    },
  },
};
