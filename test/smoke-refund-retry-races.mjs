/**
 * Four API processes at the refund retries in the same moment, over a slow
 * gateway that would refund twice if asked twice: one refund each time.
 *
 *   npm run smoke:refund-retry-races
 */
import { clearOfTheMinute } from './end-reminder-world.mjs';
import { inMinutes, refundWorld } from './refund-retry-world.mjs';
import { PAYABLE } from './security-world.mjs';

const ROUNDS = 6;
const { s, db, pkg, razorpay, apiProcess, paid, cancelWith, state, refundOf, admin, told, remove } = await refundWorld();
const four = [1, 2, 3, 4].map(apiProcess);
const [one] = four;
/** Two overlapping runs in each process, as if `running` did not exist. */
const all = (minutes) => Promise.all([...four, ...four].map((p) => p.job.sweep(inMinutes(minutes))));
const REFUSED = 'Your account does not have enough balance to carry out the refund operation.';
const sent = (b) => [razorpay.posts(b.pay).length, razorpay.given(b.pay)];

try {
  const accounts = await admin('accounts');
  razorpay.slow(40);

  for (const [first, posts] of [[REFUSED, 2], ['lost', 1], ['dead', 2]]) {
    s.section(`${ROUNDS} x first try "${first.slice(0, 20)}", then eight runs at once`);
    for (let n = 0; n < ROUNDS; n += 1) {
      const booking = await paid();
      razorpay.plan(booking.pay, first);
      await cancelWith(one, booking);
      await all(6);
      s.check(`round ${n}: refunded once`, [await state(booking), sent(booking)], [['COMPLETED 2 ended REFUNDED'], [posts, [PAYABLE * 100]]]);
    }
  }

  s.section(`${ROUNDS} x interrupted, the request itself comes back to life`);
  for (let n = 0; n < ROUNDS; n += 1) {
    const booking = await paid();
    const stopped = apiProcess();
    stopped.source.send = async () => {};
    await cancelWith(stopped, booking);
    const { id } = await refundOf(booking);
    // On the real clock, which `send` has too: so not when the API's own job runs.
    await clearOfTheMinute();
    await db.refundSend.update({ where: { refundId: id }, data: { nextTryAt: inMinutes(-1) } });
    await Promise.all([all(0), ...four.map((p) => p.source.send(id))]);
    s.check(`round ${n}: refunded once`, [await state(booking), sent(booking)], [['COMPLETED 1 ended REFUNDED'], [1, [PAYABLE * 100]]]);
  }

  s.section(`${ROUNDS} x the retry, and the same session refunded to the wallet`);
  for (let n = 0; n < ROUNDS; n += 1) {
    const booking = await paid();
    razorpay.plan(booking.pay, REFUSED);
    await cancelWith(one, booking);
    await db.bookingSession.update({ where: { id: booking.sessions[0].id }, data: { status: 'CONFIRMED' } });
    await Promise.all([all(6), cancelWith(one, booking, { mode: 'WALLET' })]);
    const { _sum } = await db.refund.aggregate({ where: { bookingId: booking.id, status: 'COMPLETED' }, _sum: { amount: true } });
    s.check(`round ${n}: the money went one way`, [Number(_sum.amount), razorpay.given(booking.pay).length <= 1], [PAYABLE, true]);
  }

  s.section('a whole package, every answer different');
  for (let n = 0; n < 3; n += 1) {
    const three = await paid({ packageId: pkg.id, weekdays: [1, 3, 5] });
    razorpay.plan(three.pay, 'dead', 'lost', REFUSED, 'lost', 'dead', '502', REFUSED);
    await Promise.all([0, 1, 2].map((k) => cancelWith(four[k], three, { n: k })));
    for (const at of [6, 40, 170, 540, 2000]) await all(at);
    const given = razorpay.given(three.pay);
    s.check(`round ${n}: three refunds, all that was paid`, [given.length, given.reduce((a, b) => a + b, 0)], [3, Number(three.payable) * 100]);
    s.check('and the booking says so', (await state(three)).every((row) => /^COMPLETED \d ended REFUNDED$/.test(row)), true);
  }

  s.section('given up by eight runs at once: told once');
  for (let n = 0; n < ROUNDS; n += 1) {
    const booking = await paid();
    razorpay.plan(booking.pay, REFUSED, 'The payment has been fully refunded already.');
    await cancelWith(one, booking);
    await all(6);
    s.check(`round ${n}`, [await state(booking), (await told(accounts, booking)).length], [['FAILED 2 ended PAID'], 1]);
  }
} finally {
  await remove();
}

s.done();
