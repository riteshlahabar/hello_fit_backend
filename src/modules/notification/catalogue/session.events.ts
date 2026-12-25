import {
  IN_APP,
  PUSH,
  PUSH_IN_APP,
  PUSH_SMS,
  PUSH_SMS_EMAIL,
  type EventDefinition,
} from './event-definition';

/** The matrix rows for the session day. */
export const SESSION_EVENTS = {
  // ------------------------------------------------------- session day
  'session.reminder_24h': {
    description: 'Reminder 24 hours before the session',
    variables: ['sessionDate', 'fromTime', 'instructorName'],
    customer: PUSH,
    instructor: PUSH,
  },
  'session.reminder_2h': {
    description: 'Reminder 2 hours before — the only reminder that also texts',
    variables: ['sessionDate', 'fromTime', 'instructorName'],
    customer: PUSH_SMS,
    instructor: PUSH_SMS,
  },
  'session.reminder_30m': {
    description: 'Reminder 30 minutes before',
    variables: ['fromTime'],
    customer: PUSH,
    instructor: PUSH,
  },
  'session.travel_started': {
    description: 'Teacher is on the way',
    priority: 'high',
    variables: ['instructorName', 'etaMinutes'],
    customer: PUSH_IN_APP,
    admin: IN_APP,
  },
  'session.checked_in': {
    description: 'Teacher checked in at the door',
    variables: ['instructorName', 'checkInAt'],
    customer: PUSH,
    instructor: IN_APP,
    admin: IN_APP,
  },
  'session.check_in_late': {
    description: 'Check-in is late or has not happened',
    priority: 'high',
    variables: ['instructorName', 'fromTime', 'minutesLate'],
    customer: PUSH,
    instructor: PUSH,
    admin: PUSH_IN_APP,
  },
  /**
   * Every 30 minutes until the End OTP is entered (client, 24-12-2026). Push
   * only: a row in the list each time would bury everything else in it.
   */
  'session.end_overdue': {
    description: 'A started session is past its end and not ended yet',
    priority: 'high',
    variables: [
      'sessionId',
      'serviceName',
      'sessionDate',
      'fromTime',
      'toTime',
      'moreOpen',
    ],
    instructor: PUSH,
  },
  'session.completed': {
    description: 'Session completed; the teacher also sees the earning',
    variables: ['sessionDate', 'serviceName', 'earning'],
    customer: ['PUSH', 'EMAIL'],
    instructor: PUSH,
  },
  'session.rescheduled': {
    description: 'Reschedule requested, approved or rejected',
    variables: ['bookingCode', 'oldDate', 'newDate', 'newFromTime', 'outcome'],
    customer: PUSH_SMS,
    instructor: PUSH,
    admin: IN_APP,
  },
  'session.cancelled': {
    description: 'Cancellation by any party',
    variables: ['bookingCode', 'sessionDate', 'cancelledBy', 'refundAmount'],
    customer: PUSH_SMS_EMAIL,
    instructor: PUSH,
    admin: IN_APP,
  },
} as const satisfies Record<string, EventDefinition>;
