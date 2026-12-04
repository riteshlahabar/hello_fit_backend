/**
 * Trainer app page 67 — Availability Management (PDF §4.6 / US-P07, client
 * 02-12-2026).
 *
 * The four client decisions, as assertions: the save is a From/To range with
 * weekdays and slots; **ranges add up** rather than replacing one another;
 * **writes need approval** while reads do not; and every date on the wire is
 * `dd-mm-yyyy`.
 *
 * Run: `npm run smoke:trainer-availability` (needs NODE_ENV=development for
 * devCode).
 */
import { smoke } from './smoke-harness.mjs';
import {
  createTrainers,
  ddmmyyyy,
  removeTrainers,
  weekdaysFromTomorrow,
} from './availability-fixture.mjs';
import { assertRefusals } from './availability-refusals.mjs';
import { assertRing } from './availability-ring.mjs';

const s = smoke();
const stamp = String(Date.now()).slice(-9);
const approvedMobile = `9${stamp}`.slice(0, 10);
const pendingMobile = `8${stamp}`.slice(0, 10);

const made = await s.cleanup((db) =>
  createTrainers(db, stamp, approvedMobile, pendingMobile),
);

async function signIn(mobile, who) {
  const sent = await s.call('POST', '/auth/otp/send', { mobile }, 200, 'none');
  const verified = await s.call(
    'POST',
    '/auth/otp/verify',
    { mobile, code: sent?.data?.devCode },
    200,
    'none',
  );
  s.setToken(who, verified?.data?.accessToken);
}

const RANGES = '/app/instructor/availability/ranges';
const MONTH = '/app/instructor/availability';
const as = (method, path, body, expect) =>
  s.call(method, path, body, expect, 'instructor');

// --------------------------------------------------------------- the gate

s.section('unauthenticated');
await s.noToken('GET', MONTH);
await s.noToken('POST', RANGES, {});

s.section('a pending trainer reads but cannot write');
await signIn(pendingMobile, 'instructor');
const pendingView = await as('GET', MONTH, undefined, 200);
s.check('pending can read', pendingView?.data?.month?.length, 7);
s.check('pending cannot edit', pendingView?.data?.canEdit, false);
s.check('pending has no ranges', pendingView?.data?.ranges, []);

// The screen validates against *this* server's policy instead of a second
// copy of it — the window and the step are `app_settings`-overridable, so a
// hard-coded mirror in Flutter would be policy living outside
// `settings.defaults.ts`. Sent at any stage, because a pending trainer's
// screen still draws the form read-only.
s.check('limits open minute', pendingView?.data?.limits?.openMinute, 300);
s.check('limits close minute', pendingView?.data?.limits?.closeMinute, 1320);
s.check('limits open time', pendingView?.data?.limits?.openTime, '05:00 AM');
s.check('limits step', pendingView?.data?.limits?.stepMinutes, 30);
s.check('limits max slots', pendingView?.data?.limits?.maxSlots, 12);
s.check('limits max range days', pendingView?.data?.limits?.maxRangeDays, 730);
// Today per the server, in IST — a handset clock is not the authority on what
// day it is here, and the From date is refused in the past against this.
s.check('today is dd-mm-yyyy', pendingView?.data?.today, ddmmyyyy(0));

const refused = await as(
  'POST',
  RANGES,
  {
    fromDate: ddmmyyyy(1),
    toDate: ddmmyyyy(7),
    weekdays: [1],
    slots: [{ startMinute: 540, endMinute: 720 }],
  },
  403,
);
s.check('gate code', s.errorCode(refused), 'ONBOARDING_INCOMPLETE');

// ------------------------------------------------------------- one save

s.section('approved trainer saves a weekly range');
await signIn(approvedMobile, 'instructor');

await assertRing(s, as, { availabilityDone: false });

const weekdays = weekdaysFromTomorrow(7);
const saved = await as(
  'POST',
  RANGES,
  {
    fromDate: ddmmyyyy(1),
    toDate: ddmmyyyy(7),
    weekdays,
    slots: [
      { startMinute: 540, endMinute: 720 },
      { startMinute: 1020, endMinute: 1200 },
    ],
  },
  201,
);

const firstRangeId = saved?.meta?.rangeId;
s.check(
  'rows = weekdays x slots',
  saved?.meta?.rowCount,
  weekdays.length * 2,
);
s.check('fromDate is dd-mm-yyyy', saved?.data?.fromDate, ddmmyyyy(1));
s.check('toDate is dd-mm-yyyy', saved?.data?.toDate, ddmmyyyy(7));
// `formatClock`, the same 12-hour string `GET /slots` already sends the
// customer — the screen gets the raw minutes beside it for its time picker.
s.check('slot start time', saved?.data?.slots?.[0]?.startTime, '09:00 AM');
s.check('slot end time', saved?.data?.slots?.[1]?.endTime, '08:00 PM');
s.check('slot start minute', saved?.data?.slots?.[0]?.startMinute, 540);
s.check('weekday labels', saved?.data?.weekdayLabels?.length, weekdays.length);

await assertRing(s, as, { availabilityDone: true });

// --------------------------------------------------------- ranges add up

s.section('a second overlapping range adds, it does not replace');
const second = await as(
  'POST',
  RANGES,
  {
    fromDate: ddmmyyyy(2),
    toDate: ddmmyyyy(4),
    weekdays: weekdaysFromTomorrow(4),
    slots: [{ startMinute: 1230, endMinute: 1320 }],
  },
  201,
);
const secondRangeId = second?.meta?.rangeId;

const both = await as('GET', MONTH, undefined, 200);
s.check('two ranges now', both?.meta?.rangeCount, 2);
s.check('message clears once set', both?.message, null);
s.check(
  'covered days include tomorrow',
  both?.data?.coveredDays?.includes(ddmmyyyy(1)),
  true,
);

s.section('a single date is From = To');
await as(
  'POST',
  RANGES,
  {
    fromDate: ddmmyyyy(3),
    toDate: ddmmyyyy(3),
    weekdays: weekdaysFromTomorrow(3),
    slots: [{ startMinute: 600, endMinute: 630 }],
  },
  201,
);

// ------------------------------------------------------------ refusals

await assertRefusals(
  s,
  as,
  { ranges: RANGES, month: MONTH },
  { ddmmyyyy, weekdaysFromTomorrow },
);

// -------------------------------------------------------------- delete

s.section('one range deletes without touching the others');
await as('DELETE', `${RANGES}/${firstRangeId}`, undefined, 200);
const afterDelete = await as('GET', MONTH, undefined, 200);
s.check('two ranges left', afterDelete?.meta?.rangeCount, 2);
s.check(
  'the deleted one is gone',
  afterDelete?.data?.ranges?.some((r) => r.rangeId === firstRangeId),
  false,
);
s.check(
  'the overlapping one survived',
  afterDelete?.data?.ranges?.some((r) => r.rangeId === secondRangeId),
  true,
);

await as('DELETE', `${RANGES}/${firstRangeId}`, undefined, 404);
await as('DELETE', `${RANGES}/${crypto.randomUUID()}`, undefined, 404);
await as('DELETE', `${RANGES}/not-a-uuid`, undefined, 400);

s.section('one trainer cannot delete another trainer’s range');
await signIn(made.other.mobile, 'instructor');
await as('DELETE', `${RANGES}/${secondRangeId}`, undefined, 404);

await s.cleanup((db) => removeTrainers(db, made));
s.done();
