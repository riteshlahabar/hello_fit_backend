/**
 * A late payment reported several times in the same moment, by the webhook, by
 * its repeat and by the app: confirmed once or refunded once. And two late
 * payments for one time of one trainer: one booking, one refund.
 *
 *   npm run smoke:late-payment-races
 */
import { PAYABLE } from './security-world.mjs';
import { lateWorld } from './late-payment-world.mjs';

const ROUNDS = 6;
const { s, db, w, held, late, webhook, verify, left, told, takeSlot, remove } = await lateWorld();
const CONFIRMED = { booking: 'PAID', sessions: 'CONFIRMED', captured: 1, invoices: 1, refunds: [] };
const REFUNDED = { booking: 'REFUNDED', sessions: 'CANCELLED_BY_ADMIN', captured: 1, invoices: 0, refunds: [`${PAYABLE} SOURCE COMPLETED PAID_AFTER_HOLD`] };
/** The gateway's report, the same one again, another event for it, and the app twice. */
const all = (b) => Promise.all([webhook(b), webhook(b, 'again'), webhook(b, 'more'), verify(b), verify(b)]);
const statuses = (answers) => answers.map((a) => a.status ?? a);

try {
  s.section(`${ROUNDS} x five reports at once, the trainer is free`);
  for (let n = 0; n < ROUNDS; n += 1) {
    const booking = await late(2 + n);
    const answers = statuses(await all(booking));
    s.check(`round ${n}: nothing broke`, answers.every((a) => a === 201 || a === 409), true);
    s.check('confirmed once', [await left(booking), await told(booking, 'booking.confirmed')], [CONFIRMED, 1]);
  }

  s.section(`${ROUNDS} x five reports at once, the time is taken`);
  for (let n = 0; n < ROUNDS; n += 1) {
    const booking = await late(10 + n);
    await takeSlot(10 + n);
    const answers = await all(booking);
    s.check(`round ${n}: the gateway is thanked, the app is told`, [answers.slice(0, 3), answers.slice(3).map((a) => a.code)], [[201, 201, 201], ['PAYMENT_REFUNDED', 'PAYMENT_REFUNDED']]);
    s.check('refunded once', [await left(booking), await told(booking, 'booking.payment_failed')], [REFUNDED, 1]);
  }

  s.section(`${ROUNDS} x two late payments, one time`);
  for (let n = 0; n < ROUNDS; n += 1) {
    const pair = [await late(20 + n), await late(20 + n)];
    await Promise.all(pair.map((b) => webhook(b)));
    const both = [await left(pair[0]), await left(pair[1])].sort((a, b) => a.booking.localeCompare(b.booking));
    s.check(`round ${n}: one booking, one refund`, both, [CONFIRMED, REFUNDED]);
  }

  s.section(`${ROUNDS} x a late payment and a new booking, one time`);
  for (let n = 0; n < ROUNDS; n += 1) {
    const booking = await late(30 + n);
    const slot = { instructorId: w.trainerId, sessionDate: new Date(`${s.day(30 + n)}T00:00:00.000Z`) };
    await Promise.all([webhook(booking), held(30 + n).catch(() => null)]);
    const holding = await db.bookingSession.count({ where: { ...slot, status: { in: ['PENDING_PAYMENT', 'CONFIRMED', 'ASSIGNED'] } } });
    const now = await left(booking);
    s.check(`round ${n}: the time is held once`, [holding, [CONFIRMED, REFUNDED].some((x) => JSON.stringify(x) === JSON.stringify(now))], [1, true]);
  }
} finally {
  await remove();
}

s.done();
