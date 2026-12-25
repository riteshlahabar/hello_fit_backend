import type { CopyByEvent } from './copy';

/** What support, membership and campaigns say. */
export const GROWTH_COPY: CopyByEvent = {
  'support.message_received': {
    ADMIN: {
      title: 'New support message',
      body: '{{number}}: {{topic}}. Open Support Messages to read it.',
      deepLink: '/management/support-messages',
    },
  },

  'membership.expiring': {
    CUSTOMER: {
      title: 'Membership {{outcome}}',
      body: 'Your {{planName}} plan {{outcome}} on {{expiresOn}}.',
      deepLink: '/membership',
    },
    ADMIN: {
      title: 'Membership {{outcome}}',
      body: '{{planName}}, {{expiresOn}}.',
      deepLink: '/admin/memberships',
    },
  },
  'campaign.broadcast': {
    CUSTOMER: {
      title: '{{title}}',
      body: '{{message}} Use code {{couponCode}}.',
      deepLink: '/offers',
    },
  },
};
