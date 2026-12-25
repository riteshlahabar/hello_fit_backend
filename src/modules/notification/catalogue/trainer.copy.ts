import type { CopyByEvent } from './copy';

/** What onboarding, documents, leave and availability say. */
export const TRAINER_COPY: CopyByEvent = {
  'onboarding.stage_changed': {
    INSTRUCTOR: {
      title: 'Application update',
      body: 'Your application is now at {{stage}}. {{reason}}',
      deepLink: '/instructor/application',
    },
    ADMIN: {
      title: 'Application update',
      body: 'Applicant moved to {{stage}}.',
      deepLink: '/admin/instructors',
    },
  },
  'document.verified': {
    INSTRUCTOR: {
      title: 'Document verified',
      body: 'Your {{docType}} has been verified.',
      deepLink: '/instructor/documents',
    },
    ADMIN: {
      title: 'Document verified',
      body: '{{docType}} verified.',
      deepLink: '/admin/instructors',
    },
  },
  'document.rejected': {
    INSTRUCTOR: {
      title: 'Document needs attention',
      body: 'Your {{docType}} was not accepted: {{remarks}} Please upload it again.',
      deepLink: '/instructor/documents',
    },
    ADMIN: {
      title: 'Document rejected',
      body: '{{docType}}: {{remarks}}',
      deepLink: '/admin/instructors',
    },
  },
  'document.expiring': {
    INSTRUCTOR: {
      title: 'Document expiring',
      body: 'Your {{docType}} expires on {{expiryDate}} ({{daysLeft}} days). Upload a new one to keep taking sessions.',
      deepLink: '/instructor/documents',
    },
    ADMIN: {
      title: 'Document expiring',
      body: '{{docType}} expires {{expiryDate}} ({{daysLeft}} days).',
      deepLink: '/admin/instructors',
    },
  },
  'leave.decided': {
    INSTRUCTOR: {
      title: 'Leave {{outcome}}',
      body: 'Your leave from {{fromDate}} to {{toDate}} was {{outcome}}.',
      deepLink: '/instructor/leave',
    },
  },

  // The Sunday prompts (client, 02-12-2026). Sent to every approved trainer
  // whether or not their schedule is set, so the copy leads with
  // `daysCovered` — it is what makes "you have 5 days set" and "you have 0
  // days set" two different messages from one event.
  'availability.weekly_reminder': {
    INSTRUCTOR: {
      title: 'Set your availability for next week',
      body: 'You have {{daysCovered}} day(s) set between {{weekFrom}} and {{weekTo}}. Customers can only book the days you publish.',
      deepLink: '/profile/availability',
    },
  },
  'availability.monthly_reminder': {
    INSTRUCTOR: {
      title: 'Set your availability for {{monthName}}',
      body: '{{monthName}} starts soon and you have {{daysCovered}} day(s) set between {{monthFrom}} and {{monthTo}}.',
      deepLink: '/profile/availability',
    },
  },
};
