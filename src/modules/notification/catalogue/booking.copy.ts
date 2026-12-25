import type { CopyByEvent } from './copy';

/** What a booking and its assignment say. */
export const BOOKING_COPY: CopyByEvent = {
  'booking.created_payment_pending': {
    CUSTOMER: {
      title: 'Finish your booking',
      body: 'Booking {{bookingCode}} is held for {{holdMinutes}} minutes. Pay ₹{{payable}} to confirm.',
      deepLink: '/bookings/{{bookingCode}}/pay',
    },
  },
  'booking.confirmed': {
    CUSTOMER: {
      title: 'Booking confirmed',
      body: 'Your session on {{sessionDate}} at {{fromTime}} is confirmed. Booking {{bookingCode}}.',
      deepLink: '/bookings/{{bookingCode}}',
    },
    ADMIN: {
      title: 'New booking',
      body: '{{bookingCode}} confirmed for {{sessionDate}} {{fromTime}}.',
      deepLink: '/admin/bookings/{{bookingCode}}',
    },
  },
  'booking.payment_failed': {
    CUSTOMER: {
      title: 'Payment not completed',
      body: 'We could not confirm booking {{bookingCode}}. {{reason}} Your slot has been released.',
      deepLink: '/bookings/{{bookingCode}}',
    },
    ADMIN: {
      title: 'Payment failed',
      body: '{{bookingCode}}: {{reason}}',
      deepLink: '/admin/bookings/{{bookingCode}}',
    },
  },

  'offer.created': {
    INSTRUCTOR: {
      title: 'New session offer',
      body: '{{areaName}}, {{sessionDate}} {{fromTime}}–{{toTime}}. {{respondBy}}',
      deepLink: '/instructor/offers',
    },
  },
  'assignment.confirmed': {
    CUSTOMER: {
      title: 'Your teacher is confirmed',
      body: '{{instructorName}} will take your session on {{sessionDate}} at {{fromTime}}.',
      deepLink: '/bookings',
    },
    INSTRUCTOR: {
      title: 'Session assigned',
      body: 'You are assigned for {{sessionDate}} at {{fromTime}}.',
      deepLink: '/instructor/schedule',
    },
    ADMIN: {
      title: 'Teacher assigned',
      body: '{{instructorName}} assigned for {{sessionDate}} {{fromTime}}.',
      deepLink: '/admin/bookings',
    },
  },
  'assignment.request_rejected': {
    CUSTOMER: {
      title: 'Request declined',
      body: '{{instructorName}} cannot take {{bookingCode}} on {{sessionDate}} at {{fromTime}}. Pick another provider — nothing has been charged twice.',
      deepLink: '/bookings/{{bookingCode}}',
    },
    ADMIN: {
      title: 'Direct request rejected',
      body: '{{instructorName}} rejected {{bookingCode}} for {{sessionDate}} {{fromTime}}.',
      deepLink: '/admin/assignment-queue',
    },
  },
  'assignment.cascade_exhausted': {
    ADMIN: {
      title: 'Assignment needed',
      body: 'No teacher accepted {{bookingCode}} for {{sessionDate}} {{fromTime}} after {{attempts}} offers.',
      deepLink: '/admin/assignment-queue',
    },
  },
};
