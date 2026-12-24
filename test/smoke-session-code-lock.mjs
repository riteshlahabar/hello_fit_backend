/**
 * Guessing a session's codes, and marking a client absent too early
 * (24-12-2026).
 *
 *   npm run smoke:session-code-lock      (ROUNDS=20 for a longer one)
 */
import { smoke } from './smoke-harness.mjs';
import { createOtpWorld, removeOtpWorld, START, END } from './session-otp-world.mjs';

const s = smoke();
const ROUNDS = Number(process.env.ROUNDS ?? 5);
const world = await s.cleanup((db) => createOtpWorld(db, String(Date.now()).slice(-9)));

const sent = await s.call('POST', '/auth/otp/send', { mobile: world.mine.mobile }, 200, 'none');
const signed = await s.call('POST', '/auth/otp/verify', { mobile: world.mine.mobile, code: sent?.data?.devCode }, 200, 'none');
s.setToken('instructor', signed?.data?.accessToken);

const send = (id, action, body, expect) =>
  s.call('POST', `/app/instructor/bookings/${id}/${action}`, body, expect, 'instructor');
const tries = (id) => s.cleanup((db) => db.sessionCodeTry.findMany({ where: { sessionId: id } }));
const status = (id) => s.cleanup(async (db) => (await db.bookingSession.findUnique({ where: { id } })).status);
const id = world.guessed;

try {
  s.section('five wrong tries lock the code');
  for (let i = 0; i < 4; i += 1) await send(id, 'start', { otp: '0000' }, 400);
  const fifth = await send(id, 'start', { otp: '0000' }, 429);
  s.check('says what and how long', fifth?.error, {
    ...fifth?.error, code: 'OTP_ATTEMPTS_EXCEEDED', message: 'Too many wrong tries for the Start OTP. Try again in 15 minutes.',
  });
  await send(id, 'start', { otp: START }, 429);
  s.check('the right code does not open it', await status(id), 'ASSIGNED');

  s.section('the wait ends, and the count starts again');
  await s.cleanup((db) => db.sessionCodeTry.updateMany({ where: { sessionId: id }, data: { lockedUntil: new Date(Date.now() - 1000) } }));
  await send(id, 'start', { otp: '0000' }, 400);
  await send(id, 'start', { otp: START }, 201);
  s.check('nothing left of it', await tries(id), []);

  s.section('the End OTP has a count of its own');
  for (let i = 0; i < 4; i += 1) await send(id, 'complete', { otp: START }, 400);
  await send(id, 'complete', { otp: END }, 201);
  s.check('the fifth try, being right, passes', await status(id), 'COMPLETED');

  s.section(`${ROUNDS} x forty guesses at the same moment`);
  for (let n = 0; n < ROUNDS; n += 1) {
    const target = world.raced;
    const seen = await Promise.all(Array.from({ length: 40 }, async (_, i) => {
      const got = await fetch(`${process.env.SMOKE_BASE_URL ?? 'http://localhost:3000/api/v1'}/app/instructor/bookings/${target}/start`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${signed?.data?.accessToken}` },
        body: JSON.stringify({ otp: String(2000 + i) }),
      });
      return got.status;
    }));
    const [row] = await tries(target);
    s.check(`round ${n}: five were looked at`, [seen.filter((x) => x === 400).length, seen.filter((x) => x === 429).length, row?.tries], [4, 36, 5]);
    await s.cleanup((db) => db.sessionCodeTry.deleteMany({ where: { sessionId: target } }));
  }

  s.section('absent only once the session should have begun');
  const absent = { reason: 'Client was not at the address', clientAbsent: true };
  const early = await send(world.mine.sessionIds[3], 'cancel', absent, 400);
  s.check('says from when', /only after the session starts, \d\d-\d\d-\d{4} \d\d:\d\d/.test(early?.error?.message), true);
  s.check('and nothing is charged', await status(world.mine.sessionIds[3]), 'ASSIGNED');
  s.check('yesterday\'s can be', (await send(world.yesterday, 'cancel', absent, 201))?.data?.status, 'NO_SHOW_CUSTOMER');
  s.check('a plain cancel needs no start time', (await send(world.mine.sessionIds[3], 'cancel', { reason: 'Unwell today' }, 201))?.data?.status, 'CANCELLED_BY_TEACHER');
} finally {
  await s.cleanup((db) => removeOtpWorld(db, world));
}

s.done();
