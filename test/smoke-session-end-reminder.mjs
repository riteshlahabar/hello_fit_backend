/**
 * Only the End OTP closes a started session, and its trainer is pushed every
 * 30 minutes until then (client, 24-12-2026).
 *
 * The crons run here from `dist`, as two API processes sharing the database,
 * with a push sender that sends nothing. No phone hears from this suite.
 *
 * Run: `npm run smoke:session-end-reminder` (needs NODE_ENV=development).
 */
import { smoke } from './smoke-harness.mjs';
import {
  apiProcess,
  clearOfTheMinute,
  createReminderWorld,
  removeReminderWorld,
  START,
  END,
} from './end-reminder-world.mjs';

const s = smoke();
const stamp = String(Date.now()).slice(-9);

async function signIn(mobile) {
  const sent = await s.call('POST', '/auth/otp/send', { mobile }, 200, 'none');
  const body = { mobile, code: sent?.data?.devCode };
  return (await s.call('POST', '/auth/otp/verify', body, 200, 'none'))?.data?.accessToken;
}

await s.cleanup(async (db) => {
  await clearOfTheMinute();
  const world = await createReminderWorld(db, stamp);
  const { mine, theirs } = world;
  const ids = world.s;

  try {
    const trainer = await signIn(mine.mobile);
    const otherTrainer = await signIn(theirs.mobile);
    const customer = await signIn((await db.user.findUnique({ where: { id: mine.customerUserId } })).mobile);
    const as = (token, method, path, body, expect = 200) => {
      s.setToken('instructor', token);
      return s.call(method, `/app/instructor/bookings${path}`, body, expect, 'instructor');
    };
    const status = async (id) => (await db.bookingSession.findUnique({ where: { id } })).status;
    const queued = (made) => db.notificationOutbox.findMany({
      where: { userId: made.trainerUserId, eventKey: 'session.end_overdue' }, orderBy: { createdAt: 'asc' },
    });
    const openIds = async (token) => (await as(token, 'GET', '/open'))?.data?.map((row) => row.sessionId);
    /** As if the last push was `minutes` ago. */
    const rewind = (minutes) => db.sessionEndReminder.updateMany({
      where: { instructorId: { in: [mine.trainerId, theirs.trainerId] } },
      data: { sentAt: new Date(Date.now() - minutes * 60_000) },
    });

    s.section('the open list: own started sessions, oldest first, no codes');
    const open = await as(trainer, 'GET', '/open');
    s.check('three, in date order', open?.data?.map((row) => row.sessionId), [ids.yesterday, ids.justOver, ids.running]);
    s.check('the interval comes from settings', open?.meta?.remindEveryMin, 30);
    const [first] = open?.data ?? [];
    s.check('short name', first?.client?.name, 'Aditi K.');
    s.check('its end, dd-mm-yyyy, IST', first?.endsAt, `${first?.slot?.date} 08:30:00`);
    s.check('no code in it', /otp|"1234"|"5678"/i.test(JSON.stringify(open)), false);
    s.check('the other trainer sees only their own', await openIds(otherTrainer), [world.their]);
    await as(customer, 'GET', '/open', undefined, 403);
    await s.noToken('GET', '/app/instructor/bookings/open');

    s.section('the cron closes nothing, and still flags a no-show');
    const pushes = [];
    const one = apiProcess(db, world, pushes);
    const two = apiProcess(db, world, pushes);
    await clearOfTheMinute();
    await one.noShows.run();
    s.check('yesterday is still open', await status(ids.yesterday), 'IN_PROGRESS');
    s.check('and unpaid', await db.earning.count({ where: { sessionId: ids.yesterday } }), 0);
    s.check('never started: a no-show', await status(ids.missed), 'NO_SHOW_TEACHER');

    s.section('two API processes, one push for each trainer');
    await clearOfTheMinute();
    await Promise.all([one.reminders.run(), two.reminders.run()]);
    await Promise.all([one.reminders.run(), two.reminders.run()]);
    s.check('one row each', [(await queued(mine)).length, (await queued(theirs)).length], [1, 1]);
    await Promise.all([one.dispatch.run(), two.dispatch.run()]);
    s.check('two pushes in all', pushes.length, 2);
    const push = pushes.find((p) => p.tokens[0] === `fake-${mine.trainerId}`);
    s.check('names the oldest and counts the other', /^Personal Training \d+, \d\d-\d\d-\d{4}, 07:30 AM – 08:30 AM and 1 more session\. /.test(push?.body), true);
    s.check('asks for the End OTP', push?.body.endsWith("End it with the client's End OTP."), true);
    s.check('no code, no customer name', /1234|5678|Aditi/.test(JSON.stringify(push)), false);
    s.check('opens its page', push?.deepLink, `/bookings/${ids.yesterday}`);
    s.check('nothing in the in-app list', await db.inAppNotification.count({ where: { userId: mine.trainerUserId } }), 0);

    s.section('again after 30 minutes, once, and not a burst after three hours');
    await rewind(29);
    await one.reminders.run();
    s.check('29 minutes: nothing', (await queued(mine)).length, 1);
    await clearOfTheMinute();
    await rewind(180);
    await Promise.all([one.reminders.run(), two.reminders.run()]);
    s.check('one more', (await queued(mine)).length, 2);

    s.section('a failed send stops nobody else, and a dead token is dropped');
    const mixed = [];
    const token = `fake-${theirs.trainerId}`;
    const bad = apiProcess(db, world, mixed, (t) => (t === token ? { ok: false, permanentFailure: true, error: '404' } : { ok: true }));
    await bad.dispatch.run();
    s.check('both were tried', mixed.length, 2);
    s.check('mine went out', (await queued(mine)).at(-1).status, 'SENT');
    s.check('the dead one is gone', (await db.device.findFirst({ where: { userId: theirs.trainerUserId } })).fcmToken, null);

    s.section('an open session blocks no other');
    await as(trainer, 'POST', `/${ids.next}/start`, { otp: START }, 201);
    await as(trainer, 'POST', `/${ids.next}/complete`, { otp: END }, 201);

    s.section('ended the next day, with one earning, and never sent after it');
    await clearOfTheMinute();
    await rewind(31);
    await one.reminders.run();
    await as(otherTrainer, 'POST', `/${ids.yesterday}/complete`, { otp: END }, 404);
    await as(trainer, 'POST', `/${ids.yesterday}/complete`, { otp: START }, 400);
    await as(trainer, 'POST', `/${ids.yesterday}/complete`, { otp: END }, 201);
    await as(trainer, 'POST', `/${ids.yesterday}/complete`, { otp: END }, 400);
    s.check('COMPLETED', await status(ids.yesterday), 'COMPLETED');
    s.check('one earning', await db.earning.count({ where: { sessionId: ids.yesterday } }), 1);
    const before = pushes.length;
    await one.dispatch.run();
    s.check('the waiting push is dropped', [pushes.length - before, (await queued(mine)).at(-1).status], [0, 'SUPPRESSED']);
    s.check('off the list', await openIds(trainer), [ids.justOver, ids.running]);

    s.section('given to another trainer: the first hears no more, the new one does');
    await db.bookingSession.update({ where: { id: ids.justOver }, data: { instructorId: theirs.trainerId } });
    const rows = [(await queued(mine)).length, (await queued(theirs)).length];
    await clearOfTheMinute();
    await one.reminders.run();
    s.check('new trainer only', [(await queued(mine)).length - rows[0], (await queued(theirs)).length - rows[1]], [0, 1]);
  } finally {
    await db.bookingSession.updateMany({ where: { id: ids.justOver }, data: { instructorId: mine.trainerId } });
    await removeReminderWorld(db, world);
  }
});

s.done();
