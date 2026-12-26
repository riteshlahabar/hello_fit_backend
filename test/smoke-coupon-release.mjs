/**
 * A coupon with a per-customer limit: the customer's own count goes down when,
 * and only when, the coupon's total does (client, 25-12-2026).
 *
 *   npm run smoke:coupon-release
 */
import { securityWorld } from './security-world.mjs';

const { s, db, made, coupon, pkg, book, settle, cancel, remove } = await securityWorld();
const where = { id: coupon.id };
const withCoupon = { couponCode: coupon.code };
const LIMIT = 'COUPON_LIMIT_REACHED';

const total = async () => (await db.coupon.findUnique({ where })).usedCount;
const usable = async (expect) => {
  const answer = await s.call('POST', '/app/customer/coupons/validate', { code: coupon.code, amount: 800 }, expect, 'customer');
  return expect === 200 ? answer?.data?.discount : s.errorCode(answer);
};
const adminCancel = (id) => s.call('POST', `/admin/bookings/${id}/cancel`, { reason: 'coupon smoke' });

/** Each part starts with nobody having used the coupon. */
async function startAgain() {
  await db.booking.updateMany({ where: { couponId: coupon.id }, data: { couponId: null } });
  await db.coupon.update({ where, data: { usedCount: 0 } });
}

try {
  await db.coupon.update({ where, data: { perCustomerLimit: 1 } });

  await s.withAdmin(async () => {
    s.section('an admin cancels an unpaid booking: both counts go back');
    const first = await book(withCoupon);
    s.check('used once', [await total(), await usable(409)], [1, LIMIT]);
    await adminCancel(first.id);
    s.check('given back', [await total(), await usable(200)], [0, 200]);
    const second = await book(withCoupon);
    s.check('and used again, once', [Number(second?.payable), await total(), await usable(409)], [708, 1, LIMIT]);
    await adminCancel(second.id);

    s.section('the same for a package');
    await startAgain();
    const three = await book({ ...withCoupon, packageId: pkg.id, weekdays: [1, 3, 5] });
    await adminCancel(three.id);
    s.check('given back', [await total(), await usable(200)], [0, 200]);

    s.section('a paid booking cancelled by an admin: stays used');
    await startAgain();
    const paid = await book(withCoupon);
    await settle(paid.id);
    await adminCancel(paid.id);
    s.check('both counts stay', [await total(), await usable(409)], [1, LIMIT]);

    s.section('a customer cancels their own unpaid booking: stays used, as the total does');
    await startAgain();
    const own = await book(withCoupon);
    s.check('cancelled', (await cancel(own.sessions[0].id)).status, 201);
    s.check('both counts stay', [await total(), await usable(409)], [1, LIMIT]);

    s.section('a hold that ran out: stays used, as the total does');
    await startAgain();
    const expired = await book(withCoupon);
    // What `BookingExpiryService` writes, without waiting for the hold to run out.
    await db.booking.update({ where: { id: expired.id }, data: { paymentStatus: 'FAILED', holdExpiresAt: null } });
    await db.bookingSession.updateMany({ where: { bookingId: expired.id }, data: { status: 'CANCELLED_BY_ADMIN' } });
    s.check('both counts stay', [await total(), await usable(409)], [1, LIMIT]);
  });
} finally {
  await remove(() => db.auditLog.deleteMany({ where: { entityId: { in: made } } }));
}

s.done();
