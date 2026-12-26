/**
 * What a reported payment may and may not do (25-12-2026): a wrong signature is
 * a 400 and marks the payment failed, a repeat of it is refused again, an order
 * opened twice answers its key both times, one customer's key says nothing to
 * another, and money the gateway only holds settles nothing.
 *
 * Development gateway only: it signs with the secret in `manual.gateway.ts`.
 *
 *   npm run smoke:payment-verify
 */
import { createHmac } from 'node:crypto';
import { securityWorld } from './security-world.mjs';

const { s, db, stamp, signIn, ask, book, settle, remove } = await securityWorld();
const sign = (orderId, paymentId) =>
  createHmac('sha256', 'hellofit-development-only').update(`${orderId}|${paymentId}`).digest('hex');
const open = (bookingId, expect = 201) => s.call('POST', '/app/customer/payments/order', { bookingId }, expect, 'customer');
const verify = (body, expect, who = 'customer') => s.call('POST', '/app/customer/payments/verify', body, expect, who);
const stateOf = async (id) => (await db.payment.findUnique({ where: { id } })).status;
const otherMobile = `7${stamp}`;

/** A report of a payment on `order`, rightly signed unless told otherwise. */
const report = (booking, order, tag, extra = {}) => {
  const gatewayPaymentId = `pay_smoke_${tag}_${stamp}`;
  return {
    bookingId: booking.id, gatewayOrderId: order.orderId, gatewayPaymentId,
    signature: sign(order.orderId, gatewayPaymentId), idempotencyKey: `smoke-${tag}-${stamp}`, ...extra,
  };
};

try {
  s.section('an order opened twice');
  const one = await book();
  const first = (await open(one.id))?.data;
  const again = (await open(one.id))?.data;
  s.check('the same order', [again?.orderId, again?.paymentId], [first?.orderId, first?.paymentId]);
  s.check('with the key both times', [first?.publicKey, again?.publicKey], ['dev_key', 'dev_key']);

  s.section('a wrong signature');
  const wrong = report(one, first, 'wrong', { signature: 'not-the-signature' });
  s.check('is refused as the customer\'s, not as our outage', s.errorCode(await verify(wrong, 400)), 'VALIDATION_FAILED');
  s.check('the payment is marked failed', await stateOf(first.paymentId), 'FAILED');
  s.check('sent again it is refused again', (await verify(wrong, 400))?.message === 'Payment confirmed', false);
  s.check('the booking is still unpaid', (await db.booking.findUnique({ where: { id: one.id } })).paymentStatus, 'UNPAID');

  s.section('paying after that');
  const second = (await open(one.id))?.data;
  s.check('a new order', second?.orderId === first.orderId, false);
  const right = report(one, second, 'right');
  s.check('is settled', (await verify(right, 201))?.data?.status, 'CAPTURED');
  s.check('sent again, the same answer', (await verify(right, 201))?.data, { paymentId: second.paymentId, status: 'CAPTURED', replayed: true });
  s.check('one invoice', await db.invoice.count({ where: { bookingId: one.id } }), 1);

  s.section("another customer with the first one's key");
  await signIn('other', otherMobile);
  s.check('finds no booking', s.errorCode(await verify(right, 404, 'other')), 'NOT_FOUND');

  s.section('two bookings, one key');
  const pair = [await book(), await book()];
  for (const booking of pair) {
    const order = (await open(booking.id))?.data;
    const paid = await verify(report(booking, order, booking.code, { idempotencyKey: `shared-${stamp}` }), 201);
    s.check('each is settled', [paid?.data?.paymentId, paid?.data?.status], [order.paymentId, 'CAPTURED']);
  }

  s.section('money the gateway only holds');
  const held = await book();
  const order = (await open(held.id))?.data;
  await db.payment.update({ where: { id: order.paymentId }, data: { status: 'AUTHORIZED' } });
  s.check('no second order', s.errorCode(await open(held.id, 409)), 'PAYMENT_PENDING');
  s.check('no paying from the wallet either', (await ask('/app/customer/payments/wallet', { bookingId: held.id })).status, 409);
  await verify(report(held, order, 'forged', { signature: 'not-the-signature' }), 400);
  s.check('a wrong signature does not undo it', await stateOf(order.paymentId), 'AUTHORIZED');
  s.check('the capture settles it', (await verify(report(held, order, 'held'), 201))?.data?.status, 'CAPTURED');

  s.section('one booking verified five times at once');
  const race = await book();
  const raced = report(race, (await open(race.id))?.data, 'race');
  const answers = await Promise.all(Array.from({ length: 5 }, () => ask('/app/customer/payments/verify', raced)));
  s.check('nothing broke', answers.every((a) => a.status === 201 || a.status === 409), true);
  s.check('one invoice', await db.invoice.count({ where: { bookingId: race.id } }), 1);
  s.check('and it is paid', (await settle(race.id)).status, 409);
} finally {
  await remove(async () => {
    const other = await db.user.findUnique({ where: { mobile: otherMobile } });
    await db.otpRequest.deleteMany({ where: { mobile: otherMobile } });
    if (other) {
      await db.refreshToken.deleteMany({ where: { userId: other.id } });
      await db.customerProfile.deleteMany({ where: { userId: other.id } });
      await db.user.delete({ where: { id: other.id } });
    }
  });
}

s.done();
