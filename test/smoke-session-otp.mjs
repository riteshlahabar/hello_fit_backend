/**
 * Start OTP and End OTP (client, 24-12-2026): start, then end, each with its
 * own code, and no way round either.
 *
 * Run: `npm run smoke:session-otp` (needs NODE_ENV=development for devCode).
 */
import { smoke } from './smoke-harness.mjs';
import { createOtpWorld, removeOtpWorld, START, END } from './session-otp-world.mjs';

const s = smoke();
const stamp = String(Date.now()).slice(-9);
const world = await s.cleanup((db) => createOtpWorld(db, stamp));
const { mine, theirs, today } = world;

async function signIn(mobile) {
  const sent = await s.call('POST', '/auth/otp/send', { mobile }, 200, 'none');
  const body = { mobile, code: sent?.data?.devCode };
  return (await s.call('POST', '/auth/otp/verify', body, 200, 'none'))?.data?.accessToken;
}

const customerMobile = (made) =>
  s.cleanup(async (db) =>
    (await db.user.findUnique({ where: { id: made.customerUserId } })).mobile);

const trainer = await signIn(mine.mobile);
const otherTrainer = await signIn(theirs.mobile);
const customer = await signIn(await customerMobile(mine));
const otherCustomer = await signIn(await customerMobile(theirs));
s.setToken('instructor', trainer);
s.setToken('customer', customer);

const as = (method, path, body, expect = 200) => s.call(method, path, body, expect, 'instructor');
const start = (id, otp, expect = 201) => as('POST', `/app/instructor/bookings/${id}/start`, { otp }, expect);
const end = (id, otp, expect = 201) => as('POST', `/app/instructor/bookings/${id}/complete`, { otp }, expect);
const row = (id) => s.cleanup((db) => db.bookingSession.findUnique({ where: { id }, include: { checkIn: true, earning: true } }));

/** [Start OTP, End OTP] as the customer sees them, on both of their routes. */
async function seen(id) {
  const list = await s.call('GET', '/app/customer/bookings', undefined, 200, 'customer');
  const detail = await s.call('GET', `/app/customer/bookings/${mine.bookingId}`, undefined, 200, 'customer');
  const pick = (sessions) => {
    const found = (sessions ?? []).find((x) => x.id === id);
    return [found?.checkInOtp, found?.checkOutOtp];
  };
  const inList = pick(list?.data?.find((b) => b.id === mine.bookingId)?.sessions);
  s.check('list and detail agree', inList, pick(detail?.data?.sessions));
  return inList;
}

s.section('before the start: Start OTP only, and no ending');
s.check('customer sees the Start OTP and no End OTP', await seen(today), [START, null]);
const tooSoon = await end(today, END, 400);
s.check('told to start it first', /Start OTP before ending/.test(tooSoon?.error?.message), true);
s.check('still ASSIGNED', (await row(today)).status, 'ASSIGNED');

s.section('only its own Start OTP starts it');
const wrong = await start(today, '0000', 400);
s.check('named after its field', [s.errorCode(wrong), wrong?.error?.message], ['OTP_INVALID', 'Incorrect Start OTP']);
const endCode = await start(today, END, 400);
s.check('the End OTP is just another wrong code', endCode?.error, wrong?.error);
await start(today, '9021', 400);
s.check('nothing written', [(await row(today)).status, (await row(today)).checkIn], ['ASSIGNED', null]);

s.section('the right code: in progress');
const begun = await start(today, START);
s.check('IN_PROGRESS', begun?.data?.status, 'IN_PROGRESS');
s.check('start time, dd-mm-yyyy', /^\d\d-\d\d-\d{4} \d\d:\d\d:\d\d$/.test(begun?.data?.startedAt), true);
s.check('check-in row written', Boolean((await row(today)).checkIn?.checkInAt), true);
s.check('customer now sees the End OTP only', await seen(today), [null, END]);
await start(today, START, 400);

s.section('the Start OTP does not end it, the End OTP does, once');
const reused = await end(today, START, 400);
s.check('refused by field', reused?.error?.message, 'Incorrect End OTP');
const ended = await end(today, END);
s.check('earning raised', ended?.data?.earning?.netAmount, 600);
const closed = await row(today);
s.check('COMPLETED with its times', [closed.status, Boolean(closed.completedAt), Boolean(closed.checkIn.checkOutAt)], ['COMPLETED', true, true]);
s.check('customer sees neither', await seen(today), [null, null]);
await end(today, END, 400);
s.check('one earning', await s.cleanup((db) => db.earning.count({ where: { sessionId: today } })), 1);

s.section('a double tap starts once and ends once');
const twice = (path, otp) => Promise.all([0, 1].map(() => fetch(`${process.env.SMOKE_BASE_URL ?? 'http://localhost:3000/api/v1'}/app/instructor/bookings/${world.raced}/${path}`, {
  method: 'POST',
  headers: { 'content-type': 'application/json', authorization: `Bearer ${trainer}` },
  body: JSON.stringify({ otp }),
}).then((r) => r.status)));
s.check('one start wins', (await twice('start', START)).filter((x) => x === 201).length, 1);
s.check('one end wins', (await twice('complete', END)).filter((x) => x === 201).length, 1);
s.check('two history rows', await s.cleanup((db) => db.bookingStatusHistory.count({ where: { sessionId: world.raced } })), 2);

s.section('the old check-in and check-out are no way round');
const at = (id, step, body, expect) => as('POST', `/app/instructor/sessions/${id}/${step}`, body, expect);
await at(world.checkout, 'check-out', { otp: END }, 400);
await at(world.checkout, 'check-in', { otp: END, overrideReason: 'Poor signal here' }, 400);
await at(world.checkout, 'check-in', { otp: START, overrideReason: 'Poor signal here' }, 201);
await at(world.checkout, 'check-out', {}, 400);
await at(world.checkout, 'check-out', { otp: START }, 400);
s.check('still running', (await row(world.checkout)).status, 'IN_PROGRESS');
await at(world.checkout, 'check-out', { otp: END }, 201);
s.check('and then done, with an earning', Boolean((await row(world.checkout)).earning), true);
await at(world.yesterday, 'check-in', { otp: START, overrideReason: 'Poor signal here' }, 400);

s.section('its own day only');
await start(world.yesterday, START, 400);
await start(mine.sessionIds[3], START, 400);

s.section('states a deploy can meet');
await end(world.running, END);
s.check('already running with no check-in row: endable', (await row(world.running)).status, 'COMPLETED');
await start(world.uncoded, START);
const minted = (await row(world.uncoded)).checkOutOtp;
s.check('no End OTP: one is made at the start', /^\d{4}$/.test(minted) && minted !== START, true);
await end(world.uncoded, minted);
await start(world.flagged, START);
s.check('the no-show flag is overturned', (await row(world.flagged)).status, 'IN_PROGRESS');

s.section('nobody else');
s.setToken('instructor', otherTrainer);
await start(world.other, '9021', 404);
await end(world.other, '9022', 404);
s.setToken('instructor', customer);
await start(world.other, '9021', 403);
await s.noToken('POST', `/app/instructor/bookings/${world.other}/start`, { otp: '9021' });
s.setToken('customer', otherCustomer);
await s.call('GET', `/app/customer/bookings/${mine.bookingId}`, undefined, 404, 'customer');

s.section('no code reaches a trainer or an admin');
s.setToken('instructor', trainer);
const leaks = (body) => /checkInOtp|checkOutOtp|check_in_otp|check_out_otp|"902[12]"/.test(JSON.stringify(body));
for (const path of [`/bookings/${world.other}`, '/bookings', '/dashboard', '/today', '/requests', '/offers', '/earnings', '/clients']) {
  s.check(`${path} carries none`, leaks(await as('GET', `/app/instructor${path}`)), false);
}
await s.withAdmin(async () => {
  s.check('admin booking detail carries none', leaks(await s.call('GET', `/admin/bookings/${mine.bookingId}`)), false);
});

s.section('five tries a code, whichever route and however the id is written');
for (let i = 0; i < 2; i += 1) await start(world.guessed, '0000', 400);
await at(world.guessed, 'check-in', { otp: '0000' }, 400);
await start(world.guessed.toUpperCase(), '0000', 400);
await start(world.guessed, '0000', 429);
const stopped = await start(world.guessed, START, 429);
s.check('stopped', s.errorCode(stopped), 'OTP_ATTEMPTS_EXCEEDED');
await start(world.guessed.toUpperCase(), START, 429);
await at(world.guessed, 'check-in', { otp: START }, 429);
s.check('and nothing started', (await row(world.guessed)).status, 'ASSIGNED');

await s.cleanup((db) => removeOtpWorld(db, world));
s.done();
