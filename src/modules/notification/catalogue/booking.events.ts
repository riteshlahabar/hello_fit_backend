import {
  IN_APP,
  PUSH,
  PUSH_IN_APP,
  PUSH_SMS,
  PUSH_SMS_EMAIL_IN_APP,
  PUSH_SMS_IN_APP,
  type EventDefinition,
} from './event-definition';

/** The matrix rows for a booking and its assignment. */
export const BOOKING_EVENTS = {
  // ------------------------------------------------------------ booking
  'booking.created_payment_pending': {
    description: 'Booking created, payment still pending',
    variables: ['bookingCode', 'payable', 'holdMinutes'],
    customer: PUSH_IN_APP,
  },
  'booking.confirmed': {
    description: 'Payment succeeded and the booking is confirmed',
    variables: ['bookingCode', 'sessionDate', 'fromTime', 'invoiceNo'],
    customer: PUSH_SMS_EMAIL_IN_APP,
    admin: IN_APP,
  },
  'booking.payment_failed': {
    description: 'Payment failed or the slot hold expired',
    variables: ['bookingCode', 'reason', 'slotStatus'],
    customer: PUSH_SMS_IN_APP,
    admin: IN_APP,
  },

  // --------------------------------------------------------- assignment
  'offer.created': {
    description: 'A session offer the teacher must accept before it cascades',
    priority: 'high',
    variables: ['areaName', 'sessionDate', 'fromTime', 'toTime', 'respondBy'],
    instructor: PUSH,
  },
  'assignment.confirmed': {
    description: 'A teacher has been assigned to the session',
    variables: ['instructorName', 'sessionDate', 'fromTime'],
    customer: PUSH_SMS,
    instructor: PUSH,
    admin: IN_APP,
  },
  /**
   * PDF §3.9 asks in so many words for a status update "when a provider
   * accepts or rejects a request". Accept is `assignment.confirmed`; this is
   * the other half, and it had no key because nothing emitted either.
   *
   * Only a `DIRECT` request raises it. An auto-assign decline is invisible to
   * the customer by design — the cascade simply asks the next teacher, and
   * telling someone their booking was turned down by a provider they never
   * chose would be alarming and useless.
   */
  'assignment.request_rejected': {
    description: 'The provider the customer picked rejected the request',
    variables: ['bookingCode', 'instructorName', 'sessionDate', 'fromTime'],
    customer: PUSH_SMS,
    admin: IN_APP,
  },
  'assignment.cascade_exhausted': {
    description: 'Nobody accepted; the session is in the admin queue',
    variables: ['bookingCode', 'sessionDate', 'fromTime', 'attempts'],
    admin: ['PUSH', 'IN_APP', 'EMAIL'],
  },
} as const satisfies Record<string, EventDefinition>;
