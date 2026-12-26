import type { CopyByEvent } from './copy';

/** What refunds, the wallet and payouts say. */
export const MONEY_COPY: CopyByEvent = {
  'refund.initiated': {
    CUSTOMER: {
      title: 'Refund initiated',
      body: '₹{{amount}} for {{bookingCode}} is on its way to your {{mode}}.',
      deepLink: '/bookings/{{bookingCode}}',
    },
    ADMIN: {
      title: 'Refund initiated',
      body: '₹{{amount}} for {{bookingCode}} via {{mode}}.',
      deepLink: '/admin/refunds',
    },
  },
  'refund.completed': {
    CUSTOMER: {
      title: 'Refund complete',
      body: '₹{{amount}} for {{bookingCode}} has been refunded to your {{mode}}.',
      deepLink: '/bookings/{{bookingCode}}',
    },
    ADMIN: {
      title: 'Refund complete',
      body: '₹{{amount}} for {{bookingCode}} settled via {{mode}}.',
      deepLink: '/admin/refunds',
    },
  },
  'refund.failed': {
    ADMIN: {
      title: 'Refund failed',
      body: '₹{{amount}} for {{bookingCode}} was not sent back. {{reason}}',
      deepLink: '/admin/payments',
    },
  },
  'wallet.credited': {
    CUSTOMER: {
      title: 'Wallet credited',
      body: '₹{{amount}} added ({{reason}}). Balance ₹{{balance}}.',
      deepLink: '/wallet',
    },
  },
  'payout.paid': {
    INSTRUCTOR: {
      title: 'Payout sent',
      body: '₹{{net}} for {{cycleFrom}}–{{cycleTo}} has been transferred. UTR {{utr}}.',
      deepLink: '/instructor/payouts',
    },
  },
  'payout.failed': {
    INSTRUCTOR: {
      title: 'Payout failed',
      body: 'Your {{cycleFrom}}–{{cycleTo}} payout could not be transferred. {{reason}}',
      deepLink: '/instructor/payouts',
    },
    ADMIN: {
      title: 'Payout failed',
      body: '{{cycleFrom}}–{{cycleTo}}: {{reason}}',
      deepLink: '/admin/payouts',
    },
  },
};
