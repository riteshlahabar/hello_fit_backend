import {
  IN_APP,
  PUSH,
  PUSH_IN_APP,
  PUSH_SMS,
  PUSH_SMS_EMAIL,
  type EventDefinition,
} from './event-definition';

/** The matrix rows for onboarding, documents, leave and availability. */
export const TRAINER_EVENTS = {
  // ------------------------------------------------------- onboarding
  'onboarding.stage_changed': {
    description: 'Application moved to a new stage',
    variables: ['stage', 'reason'],
    instructor: PUSH_SMS,
    admin: IN_APP,
  },
  'document.verified': {
    description: 'A KYC document was verified',
    variables: ['docType'],
    instructor: PUSH_SMS_EMAIL,
    admin: IN_APP,
  },
  'document.rejected': {
    description: 'A KYC document was rejected and must be replaced',
    variables: ['docType', 'remarks'],
    instructor: PUSH_SMS_EMAIL,
    admin: IN_APP,
  },
  'document.expiring': {
    description: 'A document expires soon',
    variables: ['docType', 'expiryDate', 'daysLeft'],
    instructor: PUSH_SMS_EMAIL,
    admin: IN_APP,
  },
  'leave.decided': {
    description: 'Leave approved or rejected',
    variables: ['fromDate', 'toDate', 'outcome'],
    instructor: PUSH,
  },

  // ---------------------------------------------------- availability
  // Both fire every Sunday 09:00 IST to **every approved trainer**, set or
  // not (client, 02-12-2026) — a routine prompt, not a gap alert, so a
  // trainer whose schedule is already saved still hears about the week
  // ahead. `availability-reminder.service.ts`.
  //
  // `IN_APP` alongside `PUSH` on purpose: a trainer with notifications
  // switched off at the OS level would otherwise never learn that an empty
  // schedule is why nobody can book them.
  'availability.weekly_reminder': {
    description: 'Sunday prompt to set availability for the coming week',
    variables: ['weekFrom', 'weekTo', 'daysCovered'],
    instructor: PUSH_IN_APP,
  },
  'availability.monthly_reminder': {
    description: 'Last Sunday of the month: set availability for next month',
    variables: ['monthName', 'monthFrom', 'monthTo', 'daysCovered'],
    instructor: PUSH_IN_APP,
  },
} as const satisfies Record<string, EventDefinition>;
