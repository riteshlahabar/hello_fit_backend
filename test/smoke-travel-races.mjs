/**
 * "Start travel" never undoes a cancel that lands at the same moment
 * (26-12-2026): requests sent together, many times over, and once with the
 * cancel held open so that the order is certain.
 *
 *   npm run smoke:travel-races
 */
import { securityWorld } from './security-world.mjs';

const ROUNDS = Number(process.env.ROUNDS ?? 20);
const { s, db, w, signIn, ask, book, settle, cancel, remove } = await securityWorld();
const CANCELLED = 'CANCELLED_BY_CUSTOMER';
const TAPS = [2, 4, 6, 8, 10, 12, 14, 16, 18, 20];
const pause = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });
/** Each session is tapped from its own address, or the rate limit answers in place of the route. */
const addressOf = (id) => `10.${[0, 2, 4].map((at) => parseInt(id.slice(at, at + 2), 16)).join('.')}`;
const travel = (id) => ask(`/app/instructor/sessions/${id}/start-travel`, undefined, 'instructor', 'POST', { 'x-forwarded-for': addressOf(id) });
const statusOf = async (id) => (await db.bookingSession.findUnique({ where: { id } })).status;
const trail = async (sessionId) =>
  (await db.bookingStatusHistory.findMany({ where: { sessionId, toStatus: { in: ['EN_ROUTE', CANCELLED] } }, orderBy: { createdAt: 'asc' } }))
    .map((row) => `${row.fromStatus}>${row.toStatus}`);

/** A paid session the trainer has accepted. */
async function assigned() {
  const made = await book({ sessionDate: s.day(5), fromMinute: 720, instructorId: w.trainerId });
  await settle(made.id);
  const { id } = made.sessions[0];
  await db.bookingSession.update({ where: { id }, data: { status: 'ASSIGNED' } });
  return id;
}
/** The trainer taps while another change to the session is written but not yet committed. */
async function tapDuring(id, data) {
  const sent = [];
  await db.$transaction(async (tx) => {
    await tx.bookingSession.update({ where: { id }, data });
    sent.push(travel(id));
    await pause(400);
  });
  return (await Promise.all(sent))[0];
}
/** Gives the time back, so the next round can sell it. */
const release = (id) => db.bookingSession.update({ where: { id }, data: { status: CANCELLED } });

try {
  await signIn('instructor', w.mobile);

  s.section('on its own');
  const alone = await assigned();
  const went = await travel(alone);
  s.check('it starts', [went.status, went.data?.id, went.data?.status], [201, alone, 'EN_ROUTE']);
  s.check('a second tap is refused', (await travel(alone)).status, 400);
  s.check('one history row', await trail(alone), ['ASSIGNED>EN_ROUTE']);
  await release(alone);

  s.section('a cancel that is being written while the trainer taps');
  const held = await assigned();
  s.check('the tap is refused', (await tapDuring(held, { status: CANCELLED })).status, 409);
  s.check('the cancel stands', [await statusOf(held), await trail(held)], [CANCELLED, []]);
  await release(held);

  s.section('a reassignment that is being written while the trainer taps');
  const moved = await assigned();
  const refused = await tapDuring(moved, { instructorId: null });
  s.check('the tap is refused', [refused.status, await statusOf(moved)], [409, 'ASSIGNED']);
  await release(moved);

  s.section(`${ROUNDS} x one cancel, with a tap every 2 ms around it`);
  const seen = { cancelled: 0, travelling: 0 };
  for (let n = 0; n < ROUNDS; n += 1) {
    const id = await assigned();
    const late = async (ms, send) => { await pause(ms); return send(); };
    const [gone, ...taps] = await Promise.all([cancel(id), ...TAPS.map((ms) => late(ms + n % 6, () => travel(id)))]);
    const started = taps.filter((answer) => answer.status === 201).length;
    const status = await statusOf(id);
    s.check(`round ${n}: a cancel that was accepted stands`, status, gone.status === 201 ? CANCELLED : 'EN_ROUTE');
    s.check('at most one tap starts it', started <= 1, true);
    s.check('every answer is the route\'s own', [gone, ...taps].filter((answer) => ![201, 400, 409].includes(answer.status)), []);
    const rows = await trail(id);
    s.check('the history tells the same story', [rows.filter((r) => r.endsWith('EN_ROUTE')).length, rows.filter((r) => r.endsWith(CANCELLED)).length], [started, gone.status === 201 ? 1 : 0]);
    s.check('nothing after the cancel', rows.some((r) => r.startsWith(CANCELLED)) || (gone.status === 201 && !rows.at(-1)?.endsWith(CANCELLED)), false);
    seen[gone.status === 201 ? 'cancelled' : 'travelling'] += 1;
    await release(id);
  }
  console.log(`      ${seen.cancelled} ended cancelled, ${seen.travelling} travelling`);
} finally {
  await remove();
}

s.done();
