/**
 * The trainer app's four tabs, all real data (20-11-2026): Home, Bookings,
 * Clients and Earnings — plus the §4.7 accept/reject step, which did not
 * exist on either side until today.
 *
 * Run: `npm run smoke:trainer-tabs` (needs NODE_ENV=development for devCode).
 */
import { smoke } from './smoke-harness.mjs';
import { createWorld, removeWorld } from './trainer-app-fixture.mjs';
import { checkBookings } from './trainer-tabs-booking-checks.mjs';
import { checkRequests } from './trainer-tabs-request-checks.mjs';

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
s.check('role is INSTRUCTOR', verified?.data?.user?.roles?.includes('INSTRUCTOR'), true);

const as = (method, path, body, expect = 200) =>
  s.call(method, path, body, expect, 'instructor');

s.section('page 24 — dashboard, one call');
const home = await as('GET', '/app/instructor/dashboard');
const metrics = home?.data?.metrics ?? [];
s.check('four metric tiles', metrics.length, 4);
s.check('tile order', metrics.map((m) => m.key), [
  'todaySessions',
  'bookingRequests',
  'activeClients',
  'monthEarnings',
]);
s.check("today's sessions is padded", metrics[0]?.value, '01');
s.check('one request waiting', metrics[1]?.value, '01');
s.check('one active client', metrics[2]?.value, '01');
s.check('earnings tile is rupees', metrics[3]?.value?.startsWith('₹'), true);
s.check('today is dd-mm-yyyy', /^\d{2}-\d{2}-\d{4}$/.test(home?.data?.today), true);
s.check('schedule has the ASSIGNED session', home?.data?.schedule?.length, 1);
s.check('schedule time is split', home?.data?.schedule?.[0]?.meridiem, 'AM');
s.check('client name is masked', home?.data?.schedule?.[0]?.clientLine, 'Client: Aditi K. · 60 min');
s.check('request preview present', home?.data?.requests?.[0]?.initials, 'AK');
s.check('preview carries the session id Review opens', typeof home?.data?.requests?.[0]?.sessionId, 'string');
s.check('stage reported', home?.data?.trainer?.stage, 'APPROVED');

// The ring the app now draws (client, 02-12-2026). Asserted on the wire
// because the Flutter painter reads these five fields and nothing else.
const ring = home?.data?.profileCompletion;
s.check('ring block present', typeof ring, 'object');
s.check('eight steps', ring?.totalSteps, 8);
s.check('percent is a number', typeof ring?.percent, 'number');
s.check('percent matches the count', ring?.percent, Math.round((ring?.completedSteps / 8) * 100));
s.check('every step has key + label + done', ring?.steps?.every(
  (x) => typeof x.key === 'string' && typeof x.label === 'string' && typeof x.done === 'boolean',
), true);
// Null at 100%, else the first unfinished step — the app's tap target.
s.check('nextStep is the first undone step', ring?.nextStep ?? null,
  ring?.steps?.find((x) => !x.done)?.key ?? null);

await checkBookings(s, as, made);
await checkRequests(s, as, made);

s.section('page 38 — clients, folded out of bookings with no new table');
const clients = await as('GET', '/app/instructor/clients');
s.check('one client', clients?.meta?.summary?.all, 1);
s.check('and they are active', clients?.meta?.summary?.active, 1);
s.check('name is masked', clients?.data?.[0]?.name, 'Aditi K.');
s.check('initials for the avatar', clients?.data?.[0]?.initials, 'AK');
s.check('session count', clients?.data?.[0]?.sessions, 4);
s.check('completed count', clients?.data?.[0]?.completed, 2);
s.check('joined is dd-mm-yyyy', /^\d{2}-\d{2}-\d{4}$/.test(clients?.data?.[0]?.joinedAt), true);
const noneInactive = await as('GET', '/app/instructor/clients?status=inactive');
s.check('inactive filter', noneInactive?.data?.length, 0);
const searched = await as('GET', '/app/instructor/clients?q=aditi');
s.check('search is case-insensitive', searched?.data?.length, 1);

s.section('page 39 — client profile, scoped to this trainer');
const client = await as('GET', `/app/instructor/clients/${made.customerId}`);
s.check('the right client', client?.data?.id, made.customerId);
s.check('recent sessions listed', client?.data?.recent?.length, 4);
s.check('recent dates are dd-mm-yyyy', /^\d{2}-\d{2}-\d{4}$/.test(client?.data?.recent?.[0]?.date), true);
s.check('no mobile is exposed', client?.data?.mobile, undefined);
await as(
  'GET',
  '/app/instructor/clients/00000000-0000-4000-8000-000000000000',
  undefined,
  404,
);

s.section('page 57 — earnings dashboard');
const earnings = await as('GET', '/app/instructor/earnings/summary');
s.check('default period is the month', earnings?.data?.period, 'month');
s.check('total is the net of both earnings', earnings?.data?.total, 1200);
s.check('payable is the available balance', earnings?.data?.availableBalance, 600);
s.check('paid to date', earnings?.data?.paidToDate, 600);
s.check('nothing pending', earnings?.data?.pendingAmount, 0);
s.check('two sessions counted', earnings?.data?.completedSessions, 2);
s.check('average per session', earnings?.data?.averagePerSession, 600);
s.check('six chart columns', earnings?.data?.chart?.length, 6);
s.check('this month has the money', earnings?.data?.chart?.at(-1)?.amount, 1200);
s.check('two transactions', earnings?.data?.transactions?.length, 2);
s.check('an earning reads as money in', earnings?.data?.transactions?.[0]?.direction, 'IN');
s.check('transaction names the client', earnings?.data?.transactions?.[0]?.title, 'Session · Aditi K.');
s.check('no payout scheduled yet', earnings?.data?.nextPayout, null);
const week = await as('GET', '/app/instructor/earnings/summary?period=week');
s.check('the week chip works', week?.data?.period, 'week');
await as('GET', '/app/instructor/earnings/summary?period=decade', undefined, 400);

s.section('every route refuses an anonymous caller');
await s.noToken('GET', '/app/instructor/dashboard');
await s.noToken('GET', '/app/instructor/bookings');
await s.noToken('GET', '/app/instructor/requests');
await s.noToken('GET', '/app/instructor/clients');
await s.noToken('GET', '/app/instructor/earnings/summary');

s.section('and a customer token is not an instructor token');
await s.loginCustomer();
await s.call('GET', '/app/instructor/bookings', undefined, 403, 'customer');
await s.call('GET', '/app/instructor/clients', undefined, 403, 'customer');

s.section('home answers before approval — the shell is reachable from DOCUMENTS_SUBMITTED');
await s.cleanup((db) =>
  db.instructorProfile.update({
    where: { id: made.trainerId },
    data: { onboardingStage: 'DOCUMENTS_SUBMITTED' },
  }),
);
const waiting = await as('GET', '/app/instructor/dashboard');
s.check('dashboard still answers', waiting?.data?.trainer?.stage, 'DOCUMENTS_SUBMITTED');
s.check('and says so', waiting?.data?.trainer?.active, false);
s.check('with four honest zeroes', waiting?.data?.metrics?.[0]?.value, '00');
s.check('no schedule', waiting?.data?.schedule?.length, 0);
s.check('the working tabs still 404', (await as('GET', '/app/instructor/bookings', undefined, 404)) && true, true);

await s.cleanup((db) => removeWorld(db, made));
s.done();
