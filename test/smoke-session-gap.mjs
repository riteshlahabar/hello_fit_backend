/**
 * The trainer's own break between sessions (client, 22-12-2026) — 15 minutes
 * until they set one on page 67. A time `GET /slots` offers must be one
 * `POST /bookings` takes, and a time it leaves out must be one it refuses.
 *
 *   npm run smoke:session-gap
 */
import { smoke, day } from './smoke-harness.mjs';
import { createGapWorld, removeGapWorld } from './session-gap-world.mjs';
import { assertSlotStepMigration } from './slot-step-migration.mjs';

const s = smoke();
const stamp = String(Date.now()).slice(-9);
const printed = (offset) => day(offset).split('-').reverse().join('-');
const PAGE = '/app/instructor/availability';
const RANGE = 'Break between sessions must be between 0 and 120 minutes';
const WHOLE = 'Break between sessions must be a whole number of minutes';

const w = await s.cleanup((db) => createGapWorld(db, stamp));
const made = [];

async function signIn(who, mobile) {
  const sent = await s.call('POST', '/auth/otp/send', { mobile }, 200, 'none');
  const seen = await s.call('POST', '/auth/otp/verify', { mobile, code: sent?.data?.devCode }, 200, 'none');
  s.setToken(who, seen?.data?.accessToken);
}

const trainer = (method, path, body, expect = 200) => s.call(method, path, body, expect, 'instructor');
const setGap = (sessionGapMin, expect = 200) => trainer('PATCH', PAGE, { sessionGapMin }, expect);
const gap = async () => (await trainer('GET', PAGE))?.data?.sessionGapMin;
const base = `serviceId=${w.serviceId}&addressId=${w.addressId}&instructorId=${w.trainerId}`;
const customer = (path) => s.call('GET', `/app/customer/${path}`, undefined, 200, 'customer');
const starts = async (offset) => (await customer(`slots?${base}&date=${day(offset)}`))?.data?.map((x) => x.fromMinute);

async function book(offset, fromMinute, expect = 201, instructorId = w.trainerId) {
  const answer = await s.call('POST', '/app/customer/bookings', {
    serviceId: w.serviceId, addressId: w.addressId, sessionDate: day(offset), fromMinute,
    ...(instructorId ? { instructorId } : {}),
  }, expect, 'customer');
  made.push(answer?.data?.id);
  return answer?.data?.sessions?.[0]?.id;
}

try {
  await signIn('instructor', w.mobile);
  await signIn('customer', w.customerMobile);

  s.section('a trainer who never chose has 15');
  const page = await trainer('GET', PAGE);
  s.check('the default is in force', page?.data?.sessionGapMin, 15);
  s.check('limits', [page?.data?.limits?.minSessionGapMin, page?.data?.limits?.maxSessionGapMin, page?.data?.limits?.defaultSessionGapMin], [0, 120, 15]);
  s.check('a long slot splits by session + break', await starts(2), [510, 720, 795, 1020, 1080]);

  s.section('what cannot be saved');
  for (const bad of [-1, 121]) s.check(`${bad}`, (await setGap(bad, 400))?.error?.message, RANGE);
  for (const bad of [15.5, '', '15', true, null]) {
    s.check(JSON.stringify(bad), (await setGap(bad, 400))?.error?.details, [WHOLE]);
  }
  await trainer('PATCH', PAGE, {}, 400);
  await trainer('PATCH', PAGE, { sessionGapMin: 5, instructorId: w.trainerId }, 400);
  await s.noToken('PATCH', PAGE, { sessionGapMin: 5 });
  await s.call('PATCH', PAGE, { sessionGapMin: 5 }, 403, 'customer');
  s.check('none of it was saved', await gap(), 15);

  s.section('offered = bookable, left out = refused');
  const noon = await book(2, 720);
  s.check('12:00 taken, 13:15 stays', await starts(2), [510, 795, 1020, 1080]);
  await book(2, 780, 409);
  await book(2, 795);
  await book(2, 1020);
  s.check('17:00 closes the touching 18:00', await starts(2), [510]);
  await book(2, 1080, 409);
  await s.cleanup((db) => db.bookingSession.updateMany({ where: { bookingId: { in: made.filter(Boolean) } }, data: { status: 'CONFIRMED' } }));

  s.section('slots saved with the gap between them stay open');
  const oneDay = (offset, slots) => ({
    fromDate: printed(offset), toDate: printed(offset),
    weekdays: [new Date(`${day(offset)}T00:00:00Z`).getUTCDay()], slots,
  });
  const noonHour = { startMinute: 720, endMinute: 780 };
  const offStep = await trainer('POST', `${PAGE}/ranges`, oneDay(12, [noonHour, { startMinute: 790, endMinute: 850 }]), 400);
  s.check('13:10 is refused', offStep?.error?.details?.errors, ['Slot 2: times must fall on 15-minute steps']);
  await trainer('POST', `${PAGE}/ranges`, oneDay(12, [noonHour, { startMinute: 795, endMinute: 855 }]), 201);
  s.check('12:00 and 13:15 are both offered', await starts(12), [720, 795]);
  await book(12, 720);
  s.check('12:00 booked, 13:15 still offered', await starts(12), [795]);
  await book(12, 795);

  s.section('assigning a trainer keeps the same break');
  const open = await book(3, 780, 201, null);
  await s.cleanup((db) => db.bookingSession.update({ where: { id: noon }, data: { sessionDate: new Date(`${day(3)}T00:00:00.000Z`) } }));
  const reason = 'Smoke: break between sessions';
  await s.withAdmin(async () => {
    const mine = async () => {
      const list = (await s.call('GET', `/admin/sessions/${open}/candidates`))?.data;
      const isMe = (row) => row.instructorId === w.trainerId;
      return list?.eligible?.some(isMe) ? 'ELIGIBLE' : list?.rejected?.find(isMe)?.reason;
    };
    s.check('13:00 after a 12:00 session clashes at 15', await mine(), 'CLASH');
    await s.call('POST', `/admin/sessions/${open}/assign`, { instructorId: w.trainerId, reason }, 409);
    s.check('0 is saved', (await setGap(0))?.data, { sessionGapMin: 0 });
    s.check('and is free at 0', await mine(), 'ELIGIBLE');
    await s.call('POST', `/admin/sessions/${open}/assign`, { instructorId: w.trainerId, reason }, 201);
  });

  s.section('a chosen 0 stays 0 — back to back');
  s.check('read back', await gap(), 0);
  s.check('the long slot splits by the session alone', await starts(4), [510, 720, 780, 840, 1020, 1080]);
  // The fixture's direct request is 07:30-08:30 on day 6; this one touches it.
  const touching = await book(6, 510);

  s.section('the break saves with a range, and never half of it');
  const range = oneDay(20, [{ startMinute: 600, endMinute: 660 }]);
  const refused = await trainer('POST', `${PAGE}/ranges`, { ...range, sessionGapMin: 121 }, 400);
  s.check('named', refused?.error?.details?.errors, [RANGE]);
  s.check('no hours saved either', await s.cleanup((db) => db.availabilityRule.count({ where: { instructorId: w.trainerId, startMinute: 600 } })), 0);
  await trainer('POST', `${PAGE}/ranges`, range, 201);
  s.check('left out = unchanged', await gap(), 0);
  await trainer('POST', `${PAGE}/ranges`, { ...range, sessionGapMin: 30 }, 201);
  s.check('sent = saved', await gap(), 30);
  // 08:30 goes too: the fixture has a session until 08:30 on day 4.
  s.check('new times follow it', await starts(4), [720, 810, 1020, 1080]);

  s.section('a longer break leaves existing bookings alone');
  const kept = await s.cleanup((db) => db.bookingSession.findUnique({ where: { id: touching } }));
  s.check('not moved, not cancelled', [kept?.fromMinute, kept?.status], [510, 'PENDING_PAYMENT']);
  await trainer('POST', `/app/instructor/requests/${w.requestId}/accept`, {}, 201);

  await assertSlotStepMigration(s);
} finally {
  s.check('nothing left behind', await s.cleanup((db) => removeGapWorld(db, w, made)), 0);
}
s.done();
