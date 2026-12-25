import type { CopyByEvent } from './copy';

/** What the session day says. */
export const SESSION_COPY: CopyByEvent = {
  'session.reminder_24h': {
    CUSTOMER: {
      title: 'Session tomorrow',
      body: '{{instructorName}} arrives {{sessionDate}} at {{fromTime}}.',
      deepLink: '/bookings',
    },
    INSTRUCTOR: {
      title: 'Session tomorrow',
      body: 'You have a session on {{sessionDate}} at {{fromTime}}.',
      deepLink: '/instructor/schedule',
    },
  },
  'session.reminder_2h': {
    CUSTOMER: {
      title: 'Session in 2 hours',
      body: '{{instructorName}} arrives at {{fromTime}} today.',
      deepLink: '/bookings',
    },
    INSTRUCTOR: {
      title: 'Session in 2 hours',
      body: 'Your session starts at {{fromTime}} today.',
      deepLink: '/instructor/today',
    },
  },
  'session.reminder_30m': {
    CUSTOMER: {
      title: 'Session in 30 minutes',
      body: 'Your session starts at {{fromTime}}.',
      deepLink: '/bookings',
    },
    INSTRUCTOR: {
      title: 'Session in 30 minutes',
      body: 'Time to head out — your session starts at {{fromTime}}.',
      deepLink: '/instructor/today',
    },
  },
  'session.travel_started': {
    CUSTOMER: {
      title: '{{instructorName}} is on the way',
      body: 'Arriving in about {{etaMinutes}} minutes.',
      deepLink: '/bookings',
    },
    ADMIN: {
      title: 'Teacher en route',
      body: '{{instructorName}} started travel, ETA {{etaMinutes}} min.',
      deepLink: '/admin/live-board',
    },
  },
  'session.checked_in': {
    CUSTOMER: {
      title: 'Session started',
      body: '{{instructorName}} checked in at {{checkInAt}}.',
      deepLink: '/bookings',
    },
    INSTRUCTOR: {
      title: 'Checked in',
      body: 'Check-in recorded at {{checkInAt}}.',
      deepLink: '/instructor/today',
    },
    ADMIN: {
      title: 'Check-in',
      body: '{{instructorName}} checked in at {{checkInAt}}.',
      deepLink: '/admin/live-board',
    },
  },
  'session.check_in_late': {
    CUSTOMER: {
      title: 'Running late',
      body: 'Your {{fromTime}} session has not started yet. We are following up with {{instructorName}}.',
      deepLink: '/bookings',
    },
    INSTRUCTOR: {
      title: 'Check in now',
      body: 'Your {{fromTime}} session is {{minutesLate}} minutes late. Please check in.',
      deepLink: '/instructor/today',
    },
    ADMIN: {
      title: 'Late check-in',
      body: '{{instructorName}} is {{minutesLate}} min late for {{fromTime}}.',
      deepLink: '/admin/live-board',
    },
  },
  'session.end_overdue': {
    INSTRUCTOR: {
      title: 'Session still open',
      body: "{{serviceName}}, {{sessionDate}}, {{fromTime}} – {{toTime}}{{moreOpen}}. End it with the client's End OTP.",
      deepLink: '/bookings/{{sessionId}}',
    },
  },
  'session.completed': {
    CUSTOMER: {
      title: 'Session complete',
      body: 'Your {{serviceName}} session on {{sessionDate}} is complete. Tell us how it went.',
      deepLink: '/reviews/new',
    },
    INSTRUCTOR: {
      title: 'Session complete',
      body: '₹{{earning}} added to your earnings for {{sessionDate}}.',
      deepLink: '/instructor/earnings',
    },
  },
  'session.rescheduled': {
    CUSTOMER: {
      title: 'Reschedule {{outcome}}',
      body: '{{bookingCode}} moved from {{oldDate}} to {{newDate}} at {{newFromTime}}.',
      deepLink: '/bookings/{{bookingCode}}',
    },
    INSTRUCTOR: {
      title: 'Session rescheduled',
      body: 'Now {{newDate}} at {{newFromTime}}.',
      deepLink: '/instructor/schedule',
    },
    ADMIN: {
      title: 'Reschedule {{outcome}}',
      body: '{{bookingCode}}: {{oldDate}} to {{newDate}}.',
      deepLink: '/admin/bookings/{{bookingCode}}',
    },
  },
  'session.cancelled': {
    CUSTOMER: {
      title: 'Session cancelled',
      body: 'Your {{sessionDate}} session was cancelled by {{cancelledBy}}. Refund: ₹{{refundAmount}}.',
      deepLink: '/bookings/{{bookingCode}}',
    },
    INSTRUCTOR: {
      title: 'Session cancelled',
      body: 'Your {{sessionDate}} session was cancelled.',
      deepLink: '/instructor/schedule',
    },
    ADMIN: {
      title: 'Cancellation',
      body: '{{bookingCode}} cancelled by {{cancelledBy}}, refund ₹{{refundAmount}}.',
      deepLink: '/admin/bookings/{{bookingCode}}',
    },
  },
};
