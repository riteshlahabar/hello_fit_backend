/**
 * Smoke test for the session codes on the customer's side (client,
 * 27-11-2026 and 24-12-2026): the one that is due — Start OTP before the
 * session, End OTP while it runs — must reach `GET /app/customer/bookings`
 * as well as `GET /app/customer/bookings/:id`, because "My Bookings" shows
 * the next session's code on the card and the detail screen shows all of
 * them. The start-to-end flow is `smoke:session-otp`.
 *
 * A green build proves nothing about a Prisma `select` — this drives one.
 * It reads the DB for a customer who already owns a booking rather than
 * seeding one: the shape is what is under test, not the booking flow, which
 * `smoke-web-booking-flow` already covers.
 *
 *   npm run build && node -r dotenv/config dist/main.js &
 *   npm run smoke:session-code
 */
import { smoke } from './smoke-harness.mjs';

const s = smoke();

const CODE = /^\d{4}$/;

/** A customer with at least one session, and their login mobile. */
const owner = await s.cleanup(async (db) => {
  const session = await db.bookingSession.findFirst({
    where: {
      booking: { deletedAt: null },
      // Some old test rows were inserted without a code; no booking made
      // through the API is.
      checkInOtp: { not: null },
      status: { in: ['PENDING_PAYMENT', 'CONFIRMED', 'ASSIGNED', 'EN_ROUTE'] },
    },
    orderBy: { createdAt: 'desc' },
    select: {
      bookingId: true,
      booking: {
        select: {
          customer: { select: { user: { select: { mobile: true } } } },
        },
      },
    },
  });

  return session
    ? { bookingId: session.bookingId, mobile: session.booking.customer.user.mobile }
    : null;
});

if (!owner) {
  console.log('  ! no booking in this database; run smoke:web-booking-flow');
  s.done();
}

await s.loginCustomer(owner.mobile);

s.section('the list carries the code');

const list = await s.call(
  'GET',
  '/app/customer/bookings',
  undefined,
  200,
  'customer',
);
s.check('rows is an array', Array.isArray(list?.data), true);

const booking = (list?.data ?? []).find((b) => b.id === owner.bookingId);
s.check('this customer owns a booking with sessions', !!booking, true);

const WAITING = ['PENDING_PAYMENT', 'CONFIRMED', 'ASSIGNED', 'EN_ROUTE'];

/** What the customer may hold in each state: [Start OTP, End OTP]. */
const due = (session) => [
  WAITING.includes(session.status),
  session.status === 'IN_PROGRESS',
];
const held = (session) => [
  CODE.test(String(session?.checkInOtp ?? '')),
  CODE.test(String(session?.checkOutOtp ?? '')),
];
const known = (booking?.sessions ?? []).filter(
  (session) => !['REASSIGNMENT_NEEDED', 'RESCHEDULE_REQUESTED', 'NO_SHOW_TEACHER'].includes(session.status),
);

for (const session of known) {
  s.check(
    `list session ${session.sequence} (${session.status}) carries only the code that is due`,
    held(session),
    due(session),
  );
}

s.section('the detail route carries it too');

const detail = await s.call(
  'GET',
  `/app/customer/bookings/${booking.id}`,
  undefined,
  200,
  'customer',
);
const codes = (sessions) => (sessions ?? []).map((x) => [x.checkInOtp, x.checkOutOtp]);
s.check(
  'list and detail agree on every code',
  codes(detail?.data?.sessions),
  codes(booking?.sessions),
);

s.section('it is the owner’s code and nobody else’s');

// The code is what closes a booking, so reaching it must need the owner's
// token. `listForCustomer` is scoped by the customer the controller resolved
// from the token; this is the assertion that the scoping is really there.
await s.noToken('GET', '/app/customer/bookings');

await s.loginCustomer();
const theirs = await s.call(
  'GET',
  '/app/customer/bookings',
  undefined,
  200,
  'customer',
);
s.check(
  'a different customer sees none of those bookings',
  (theirs?.data ?? []).some((b) => b.id === booking.id),
  false,
);

s.done();
