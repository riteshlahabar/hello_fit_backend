/**
 * One gateway order for one booking, however many requests ask for it in the
 * same moment, and all of them get that one (26-12-2026).
 *
 *   npm run smoke:order-races
 */
import { DEFAULT_SETTINGS } from '../dist/modules/settings/settings.defaults.js';
import { OrderOpeningRepository } from '../dist/modules/payment/order-opening.repository.js';
import { PaymentOrderService } from '../dist/modules/payment/payment-order.service.js';
import { PaymentRepository } from '../dist/modules/payment/payment.repository.js';
import { UnpaidBookingService } from '../dist/modules/payment/unpaid-booking.service.js';
import { PAYABLE, securityWorld } from './security-world.mjs';

const ROUNDS = 10;
const { s, db, w, stamp, ask, book, remove } = await securityWorld();
const open = (booking) => ask('/app/customer/payments/order', { bookingId: booking.id });
const opened = (booking) => db.payment.findMany({ where: { bookingId: booking.id }, orderBy: { createdAt: 'asc' } });
const ago = (seconds) => new Date(Date.now() - seconds * 1000);

/** A gateway that takes its time, asked by two API processes. */
const asked = [];
const answers = [];
const slowGateway = {
  name: 'MANUAL',
  publicKey: () => 'slow_key',
  async createOrder({ receipt }) {
    asked.push(receipt);
    await new Promise((next) => { setTimeout(next, 700); });
    if (answers.shift() === 'down') throw new Error('gateway down');
    return { orderId: `order_slow_${stamp}_${asked.length}` };
  },
};
const apiProcess = () => new PaymentOrderService(
  new OrderOpeningRepository(db), new UnpaidBookingService(new PaymentRepository(db)), { get: (key) => DEFAULT_SETTINGS[key] }, slowGateway,
);
const two = [apiProcess(), apiProcess()];
const both = (booking) => Promise.all([...two, ...two].map((p) => p.createOrder(w.customerId, booking.id).then((o) => o.orderId, (e) => e.message)));

try {
  s.section(`${ROUNDS} x five requests at once`);
  for (let n = 0; n < ROUNDS; n += 1) {
    const booking = await book();
    const answers = await Promise.all([1, 2, 3, 4, 5].map(() => open(booking)));
    const rows = await opened(booking);
    s.check(`round ${n}: all are answered`, answers.map((a) => a.status), [201, 201, 201, 201, 201]);
    s.check('one order, the same for all', [rows.length, new Set(answers.map((a) => a.data?.orderId)).size, answers[0].data?.orderId], [1, 1, rows[0].gatewayOrderId]);
    s.check('with everything a client needs', answers.every((a) => a.data?.amount === PAYABLE && a.data.publicKey && a.data.paymentId === rows[0].id), true);
  }

  s.section('two API processes, a slow gateway');
  const slow = await book();
  s.check('asked once, one order for all', [new Set(await both(slow)).size, asked.length, (await opened(slow)).length], [1, 1, 1]);
  const down = await book();
  answers.push('down');
  const got = await both(down);
  s.check('one that fails: its caller is told, the others get the next one',
    [got.filter((g) => g === 'gateway down').length, new Set(got).size, asked.length, (await opened(down)).length], [1, 2, 3, 1]);

  s.section('one whose request was cut short');
  const cut = await book();
  await db.payment.create({ data: { bookingId: cut.id, gateway: 'MANUAL', amount: PAYABLE, updatedAt: ago(600) } });
  const taken = await Promise.all([open(cut), open(cut)]);
  s.check('is taken over, once', [taken.map((a) => a.status), (await opened(cut)).map((p) => p.gatewayOrderId === taken[0].data?.orderId)], [[201, 201], [true]]);
} finally {
  await remove();
}

s.done();
