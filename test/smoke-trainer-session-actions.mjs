/**
 * Page 32's buttons — Start session, End session (client, 24-12-2026) and
 * Cancel (client, 23-11-2026). The codes themselves are `smoke:session-otp`.
 *
 * The OTP path, both cancel branches, and that the new status is what every
 * other surface reads: the bucket summary, the filter chips and the earning
 * row all move off the one tap.
 *
 * Run: `npm run smoke:trainer-session-actions` (needs NODE_ENV=development
 * for devCode).
 */
import { smoke } from './smoke-harness.mjs';
import { createWorld, removeWorld } from './trainer-app-fixture.mjs';

const s = smoke();
const stamp = String(Date.now()).slice(-9);
const mobile = `9${stamp}`.slice(0, 10);

const made = await s.cleanup((db) => createWorld(db, stamp, mobile));

s.section('sign the fixture trainer in');
const sent = await s.call('POST', '/auth/otp/send', { mobile }, 200, 'none');
const verified = await s.call(
  'POST',
  '/auth/otp/verify',
  { mobile, code: sent?.data?.devCode },
  200,
  'none',
);
s.setToken('instructor', verified?.data?.accessToken);

const as = (method, path, body, expect = 200) =>
  s.call(method, path, body, expect, 'instructor');

// sessionIds: 0,1 COMPLETED · 2 ASSIGNED today · 3 ASSIGNED +4d · 4 CONFIRMED +6d
const [, , today, later, confirmed] = made.sessionIds;

s.section('page 32 offers Start and Cancel on a live booking');
const before = await as('GET', `/app/instructor/bookings/${today}`);
s.check('status is ASSIGNED', before?.data?.status, 'ASSIGNED');
s.check('Start is offered', before?.data?.canStart, true);
s.check('End is not, until it has started', before?.data?.canComplete, false);
s.check('Cancel is offered', before?.data?.canCancel, true);

s.section('a session cannot be started or ended before its day, even with its code');
const early = await as('GET', `/app/instructor/bookings/${later}`);
s.check('Start is not offered', early?.data?.canStart, false);
s.check('End is not offered', early?.data?.canComplete, false);
s.check('Cancel still is', early?.data?.canCancel, true);
await as('POST', `/app/instructor/bookings/${later}/start`, { otp: '1234' }, 400);
await as('POST', `/app/instructor/bookings/${later}/complete`, { otp: '5678' }, 400);
s.check('and it stays open', (await as('GET', `/app/instructor/bookings/${later}`))?.data?.status, 'ASSIGNED');

s.section('the code is the proof — a wrong one does not start');
const wrong = await as(
  'POST',
  `/app/instructor/bookings/${today}/start`,
  { otp: '9999' },
  400,
);
s.check('rejected as a bad code', s.errorCode(wrong), 'OTP_INVALID');
const stillOpen = await as('GET', `/app/instructor/bookings/${today}`);
s.check('status untouched by the failed attempt', stillOpen?.data?.status, 'ASSIGNED');
await as('POST', `/app/instructor/bookings/${today}/start`, { otp: '12' }, 400);

s.section('Start session — IN_PROGRESS, and End session takes its place');
await as('POST', `/app/instructor/bookings/${today}/start`, { otp: '1234' }, 201);
const running = await as('GET', `/app/instructor/bookings/${today}`);
s.check('status is IN_PROGRESS', running?.data?.status, 'IN_PROGRESS');
s.check('the pill says so', running?.data?.statusLabel, 'IN PROGRESS');
s.check('Start is gone', running?.data?.canStart, false);
s.check('End is offered', running?.data?.canComplete, true);
s.check('a started session cannot be cancelled', running?.data?.canCancel, false);

s.section('End session — one tap writes COMPLETED and the earning');
const done = await as(
  'POST',
  `/app/instructor/bookings/${today}/complete`,
  { otp: '5678' },
  201,
);
s.check('session id echoed', done?.data?.sessionId, today);
s.check('earning raised', typeof done?.data?.earning?.id, 'string');
s.check('earning is the session value', done?.data?.earning?.sessionValue, 800);
s.check('commission taken at 25%', done?.data?.earning?.commissionAmount, 200);
s.check('net to the trainer', done?.data?.earning?.netAmount, 600);
s.check('earning waits out the dispute window', done?.data?.earning?.status, 'PENDING');

s.section('and the status is COMPLETED everywhere the trainer looks');
const after = await as('GET', `/app/instructor/bookings/${today}`);
s.check('detail says COMPLETED', after?.data?.status, 'COMPLETED');
s.check('pill follows', after?.data?.statusLabel, 'COMPLETED');
s.check('bucket follows', after?.data?.bucket, 'completed');
s.check('no second Completed', after?.data?.canComplete, false);
s.check('and nothing left to cancel', after?.data?.canCancel, false);
const list = await as('GET', '/app/instructor/bookings');
s.check('summary counts three completed', list?.meta?.summary?.completed, 3);
s.check('the card counts it', list?.data?.[0]?.sessionCounts?.completed, 3);
s.check('completed chip waits for the last session', (await as('GET', '/app/instructor/bookings?status=completed'))?.data?.length, 0);

s.section('a completed session cannot be completed or cancelled again');
await as('POST', `/app/instructor/bookings/${today}/complete`, { otp: '5678' }, 400);
await as(
  'POST',
  `/app/instructor/bookings/${today}/cancel`,
  { reason: 'Changed my mind' },
  400,
);

s.section('Cancel, client absent — NO_SHOW_CUSTOMER, charged per policy');
// Its own day is six days off: nobody can be absent from it yet.
await as(
  'POST',
  `/app/instructor/bookings/${confirmed}/cancel`,
  { reason: 'Client was not available at the address', clientAbsent: true },
  400,
);
await s.cleanup((db) =>
  db.bookingSession.update({
    where: { id: confirmed },
    data: { sessionDate: new Date(Date.now() - 86_400_000) },
  }));
const absent = await as(
  'POST',
  `/app/instructor/bookings/${confirmed}/cancel`,
  { reason: 'Client was not available at the address', clientAbsent: true },
  201,
);
s.check('status is the customer no-show', absent?.data?.status, 'NO_SHOW_CUSTOMER');
s.check('slab recorded', absent?.data?.refund?.slab, 'CUSTOMER_NO_SHOW');
s.check('nothing refunded at a 100% charge', absent?.data?.refund?.amount, 0);
s.check('no goodwill on a customer no-show', absent?.data?.refund?.goodwillCredit, 0);
const absentRow = await as('GET', `/app/instructor/bookings/${confirmed}`);
s.check('detail agrees', absentRow?.data?.status, 'NO_SHOW_CUSTOMER');
s.check('and it reads as cancelled', absentRow?.data?.bucket, 'cancelled');

s.section('Cancel, any other reason — CANCELLED_BY_TEACHER, full refund');
const own = await as(
  'POST',
  `/app/instructor/bookings/${later}/cancel`,
  { reason: 'Medical emergency' },
  201,
);
s.check('status is the trainer cancellation', own?.data?.status, 'CANCELLED_BY_TEACHER');
s.check('customer refunded in full', own?.data?.refund?.percent, 100);
s.check('refund is the session value', own?.data?.refund?.amount, 800);
s.check('goodwill on top', own?.data?.refund?.goodwillCredit, 100);
s.check('credited to the wallet', own?.data?.refund?.mode, 'WALLET');
s.check('wallet balance returned', String(own?.data?.walletBalance), '800');

s.section('the reason is compulsory, and only the owner may close a booking');
await as('POST', `/app/instructor/bookings/${later}/cancel`, {}, 400);
await as('POST', `/app/instructor/bookings/${later}/cancel`, { reason: 'no' }, 400);
await as(
  'POST',
  '/app/instructor/bookings/11111111-1111-4111-8111-111111111111/complete',
  { otp: '1234' },
  404,
);
await s.noToken('POST', `/app/instructor/bookings/${today}/complete`, { otp: '1234' });
await s.noToken('POST', `/app/instructor/bookings/${today}/cancel`, { reason: 'x' });

s.section('the audit trail carries every one of those transitions');
await s.cleanup(async (db) => {
  const history = await db.bookingStatusHistory.findMany({
    where: { bookingId: made.bookingId },
    select: { sessionId: true, fromStatus: true, toStatus: true, actorType: true },
    orderBy: { createdAt: 'desc' },
  });
  const of = (id) => history.find((h) => h.sessionId === id);
  s.check('four rows written', history.length, 4);
  s.check('completion logged', of(today)?.toStatus, 'COMPLETED');
  s.check('from its previous status', of(today)?.fromStatus, 'IN_PROGRESS');
  s.check('the start is logged too', history.some((h) => h.sessionId === today && h.toStatus === 'IN_PROGRESS' && h.fromStatus === 'ASSIGNED'), true);
  s.check('actor is the trainer', of(today)?.actorType, 'INSTRUCTOR');
  s.check('no-show logged', of(confirmed)?.toStatus, 'NO_SHOW_CUSTOMER');
  s.check('cancellation logged', of(later)?.toStatus, 'CANCELLED_BY_TEACHER');

  const withheld = await db.earning.findFirst({
    where: { sessionId: later },
    select: { status: true },
  });
  s.check('no earning survives a trainer cancellation', withheld, null);

  await removeWorld(db, made);
});

s.done();
