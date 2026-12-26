/**
 * Money that arrives after the 15-minute hold ended (client, 26-12-2026): the
 * booking is confirmed when the trainer is still free, otherwise all of it goes
 * back to where it came from. Never a paid booking with nothing in it. Takes
 * up to a minute more for the one hold the real job lets run out.
 *
 *   npm run smoke:late-payment
 */
import { PAYABLE } from './security-world.mjs';
import { lateWorld } from './late-payment-world.mjs';

const { s, db, w, pkg, coupon, ask, held, expire, late, webhook, verify, left, told, takeSlot, cancel, setWallet, remove } = await lateWorld();
const sentBack = (slab, amount = PAYABLE) => `${amount} SOURCE COMPLETED ${slab}`;
const CONFIRMED = { booking: 'PAID', sessions: 'CONFIRMED', captured: 1, invoices: 1, refunds: [] };
const refunded = (slab, sessions = 'CANCELLED_BY_ADMIN', amount) =>
  ({ booking: 'REFUNDED', sessions, captured: 1, invoices: 0, refunds: [sentBack(slab, amount)] });
const asCustomer = async ({ id }) => (await s.call('GET', `/app/customer/bookings/${id}`, undefined, 200, 'customer'))?.data;

try {
  s.section('a hold the real job lets run out');
  const real = await held(2);
  await db.booking.update({ where: { id: real.id }, data: { holdExpiresAt: new Date(Date.now() - 1000) } });

  s.section('the trainer is still free');
  const one = await late(3);
  s.check('the webhook is accepted', await webhook(one), 201);
  s.check('the booking is confirmed', await left(one), CONFIRMED);
  s.check('and the customer is told once', await told(one, 'booking.confirmed'), 1);
  s.check('the trainer is asked', await db.assignment.count({ where: { session: { bookingId: one.id } } }), 1);
  const app = await late(4);
  s.check('the app reports it first', (await verify(app)).status, 201);
  s.check('confirmed', await left(app), CONFIRMED);
  const three = await late(6, { packageId: pkg.id, weekdays: [1, 3, 5] });
  await webhook(three);
  s.check('a package, all three', [await left(three), three.sessions.length], [CONFIRMED, 3]);
  const nobody = await late(5, { instructorId: undefined });
  await webhook(nobody);
  s.check('no trainer was chosen', await left(nobody), CONFIRMED);

  s.section('somebody else has the time');
  const gone = await late(20);
  await takeSlot(20);
  s.check('the webhook is accepted', await webhook(gone), 201);
  s.check('all of it goes back, with no invoice', await left(gone), refunded('PAID_AFTER_HOLD'));
  s.check('the customer is told once', [await told(gone, 'booking.payment_failed'), await told(gone, 'booking.confirmed')], [1, 0]);
  const answer = await verify(gone);
  s.check('the app is told so too', [answer.status, answer.code, answer.message?.includes('₹944.00 will be sent back')], [409, 'PAYMENT_REFUNDED', true]);
  s.check('and asking again changes nothing', [(await verify(gone)).status, await left(gone)], [409, refunded('PAID_AFTER_HOLD')]);
  s.check('it does not read as paid', (await asCustomer(gone))?.paymentStatus, 'FAILED');
  const list = (await s.call('GET', '/app/customer/bookings', undefined, 200, 'customer'))?.data?.find((row) => row.id === gone.id);
  s.check('nor in the list, which shows no refund rows', [list?.paymentStatus, 'refunds' in (list ?? {})], ['FAILED', false]);
  const refunds = (await s.call('GET', '/app/customer/refunds', undefined, 200, 'customer'))?.data ?? [];
  s.check('the refund is on the refunds page', refunds.find((row) => row.bookingId === gone.id)?.amount, PAYABLE);
  s.check('it cannot be paid again', (await ask('/app/customer/payments/order', { bookingId: gone.id })).status, 409);

  s.section('part of a package is taken, the trainer is off, the time has passed');
  const part = await late(27, { packageId: pkg.id, weekdays: [1, 3, 5] });
  const last = part.sessions.at(-1);
  const blocker = await held(28);
  await db.bookingSession.updateMany({ where: { bookingId: blocker.id }, data: { sessionDate: last.sessionDate } });
  await webhook(part);
  s.check('all or nothing', await left(part), refunded('PAID_AFTER_HOLD', undefined, Number(part.payable)));
  const past = await late(21);
  await db.bookingSession.updateMany({ where: { bookingId: past.id }, data: { sessionDate: new Date(`${s.day(-1)}T00:00:00.000Z`) } });
  await webhook(past);
  s.check('a time that has passed', await left(past), refunded('PAID_AFTER_HOLD'));
  const off = await late(22);
  await db.instructorProfile.update({ where: { id: w.trainerId }, data: { status: 'SUSPENDED' } });
  await webhook(off);
  await db.instructorProfile.update({ where: { id: w.trainerId }, data: { status: 'ACTIVE' } });
  s.check('a suspended trainer', await left(off), refunded('PAID_AFTER_HOLD'));

  s.section('cancelled on purpose: never brought back');
  const usable = () => ask('/app/customer/coupons/validate', { code: coupon.code, amount: 800 }).then((a) => a.status);
  const used = async () => [(await db.coupon.findUnique({ where: { id: coupon.id } })).usedCount, await usable()];
  await db.coupon.update({ where: { id: coupon.id }, data: { perCustomerLimit: 1 } });
  await s.withAdmin(async () => {
    const byAdmin = await held(23, { couponCode: coupon.code });
    await s.call('POST', `/admin/bookings/${byAdmin.id}/cancel`, { reason: 'late smoke' });
    s.check('the coupon went back', await used(), [0, 200]);
    await webhook(byAdmin);
    s.check('by an admin', await left(byAdmin), refunded('PAID_AFTER_CANCEL', undefined, 708));
    s.check('the coupon is still back, on both counts', await used(), [0, 200]);

    s.section('nothing left to pay for');
    await setWallet(5000);
    const empty = await held(24);
    await s.call('POST', `/admin/bookings/${empty.id}/cancel`, { reason: 'late smoke' });
    s.check('not from the wallet', (await ask('/app/customer/payments/wallet', { bookingId: empty.id })).status, 409);
    s.check('and nothing was taken', Number((await db.walletAccount.findUnique({ where: { customerId: w.customerId } })).balance), 5000);
    const expired = await late(24);
    s.check('nor by hand', (await ask(`/admin/bookings/${expired.id}/confirm-payment`, {}, 'admin')).status, 409);
    s.check('it stays as it was', (await left(expired)).booking, 'FAILED');
  });
  const own = await held(25);
  await cancel(own.sessions[0].id);
  await webhook(own);
  s.check('by the customer', await left(own), refunded('PAID_AFTER_CANCEL', 'CANCELLED_BY_CUSTOMER'));

  const removed = await held(25);
  await cancel(removed.sessions[0].id);
  await db.booking.update({ where: { id: removed.id }, data: { deletedAt: new Date() } });
  await webhook(removed);
  s.check('deleted since', await left(removed), refunded('PAID_AFTER_CANCEL', 'CANCELLED_BY_CUSTOMER'));

  s.section('a second payment for one already sent back');
  const twin = { ...gone, code: `${gone.code}b`, orderId: `order_twin_${gone.code}` };
  await db.payment.create({ data: { bookingId: gone.id, gateway: 'MANUAL', gatewayOrderId: twin.orderId, amount: PAYABLE, status: 'CREATED' } });
  s.check('goes back too', [await webhook(twin), await left(gone)], [201, { ...refunded('PAID_AFTER_HOLD'), captured: 2, refunds: [sentBack('PAID_AFTER_HOLD'), sentBack('PAID_AFTER_HOLD')] }]);

  s.section('the coupon of a hold that ran out: used once, either way');
  const kept = await late(26, { couponCode: coupon.code });
  await webhook(kept);
  s.check('confirmed', [(await left(kept)).booking, await used()], ['PAID', [1, 409]]);
  await db.coupon.update({ where: { id: coupon.id }, data: { perCustomerLimit: 2 } });
  const lost = await held(29, { couponCode: coupon.code });
  await expire(lost);
  await takeSlot(29);
  await webhook(lost);
  s.check('refunded: stays used, as every hold that ran out', [(await left(lost)).booking, await used()], ['REFUNDED', [2, 409]]);

  s.section('the one the job released');
  for (let n = 0; n < 40 && (await left(real)).booking === 'UNPAID'; n += 1) await new Promise((r) => { setTimeout(r, 2000); });
  s.check('released', (await left(real)).booking, 'FAILED');
  await webhook(real);
  s.check('and confirmed when the money came', await left(real), CONFIRMED);
} finally {
  await remove();
}

s.done();
