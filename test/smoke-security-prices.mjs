/**
 * A customer cannot name their own price, length or refund (24-12-2026).
 *
 *   npm run smoke:security-prices
 *
 * `discount`, `walletApplied`, `distanceKm` and `toMinute` are still accepted
 * — installed apps send some of them — and change nothing. A refund is worked
 * out on what was paid, so the GST comes back and a coupon's money never does.
 */
import { PAYABLE, PRICE, securityWorld } from './security-world.mjs';

const { s, db, w, coupon, pkg, ask, book, settle, cancel, remove } = await securityWorld();
const paise = (rupees) => Math.round(Number(rupees) * 100);
const preview = async (id) =>
  (await s.call('GET', `/app/customer/sessions/${id}/cancellation-preview`, undefined, 200, 'customer'))?.data;
const session = (id) => db.bookingSession.findUnique({ where: { id } });
const refunds = (bookingId) => db.refund.findMany({ where: { bookingId } });

try {
  s.section('figures the client sends are ignored');
  const claimed = { discount: 799, walletApplied: 943, distanceKm: 400 };
  const quote = (await ask('/app/customer/bookings/quote', { serviceId: w.serviceId, ...claimed })).data;
  s.check('quote', [quote?.payable, quote?.discount, quote?.walletApplied, quote?.travelCharge], [PAYABLE, 0, 0, 0]);
  const cheap = await book({ ...claimed, toMinute: 1439 });
  s.check('booking', [cheap?.payable, cheap?.breakup?.discount, cheap?.breakup?.walletApplied].map(Number), [PAYABLE, 0, 0]);
  s.check('one hour is one hour', cheap?.sessions?.[0]?.toMinute, 660);
  const early = await book({ toMinute: 601 });
  s.check('nor a shorter one', early?.sessions?.[0]?.toMinute, 660);

  s.section('no coupon: the refund is all that was paid, GST included');
  await settle(cheap.id);
  s.check('preview', (await preview(cheap.sessions[0].id))?.refundAmount, PAYABLE);
  s.check('refund', (await cancel(cheap.sessions[0].id)).data?.refund?.amount, PAYABLE);

  s.section('a coupon of 200 on one session');
  const one = await book({ couponCode: coupon.code, discount: 1 });
  s.check('the coupon is the discount', [Number(one?.payable), one?.breakup?.discount], [708, 200]);
  await settle(one.id);
  s.check('the trainer still earns on 800', Number((await session(one.sessions[0].id)).sessionValue), PRICE);
  s.check('preview', (await preview(one.sessions[0].id))?.refundAmount, 708);
  const twice = await Promise.all([cancel(one.sessions[0].id), cancel(one.sessions[0].id, 'SOURCE'), cancel(one.sessions[0].id)]);
  s.check('one of three wins', twice.filter((r) => r.status === 201).length, 1);
  s.check('and refunds 708 once', (await refunds(one.id)).map((r) => Number(r.amount)), [708]);

  s.section('a coupon on a package of three');
  const three = await book({ packageId: pkg.id, couponCode: coupon.code, weekdays: [1, 3, 5] });
  s.check('three sessions', three?.sessions?.length, 3);
  await settle(three.id);
  const first = (await cancel(three.sessions[0].id)).data?.refund?.amount;
  s.check('the first gives back its share of what was paid', first, 865.34);
  s.check('two are still on', (await refunds(three.id)).length, 1);
  await Promise.all([cancel(three.sessions[1].id), cancel(three.sessions[2].id)]);
  const all = await refunds(three.id);
  s.check('all three: 2400 less 200 with GST, to the paisa', all.reduce((sum, r) => sum + paise(r.amount), 0), 259_600);
  s.check('which is what was paid', paise(three.payable), 259_600);

  s.section('a booking from before, with a price the customer had made up');
  const old = await book();
  await settle(old.id);
  await db.booking.update({ where: { id: old.id }, data: { payable: 1, walletApplied: 943 } });
  s.check('gives back the 1 that was paid', (await cancel(old.sessions[0].id)).data?.refund?.amount, 1);

  s.section('a cancelled booking does not give the coupon back');
  const used = await db.coupon.findUnique({ where: { id: coupon.id } });
  s.check('two uses, both spent', used.usedCount, 2);
} finally {
  await remove();
}

s.done();
