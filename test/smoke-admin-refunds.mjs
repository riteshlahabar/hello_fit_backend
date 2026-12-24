/**
 * Admin Cancel gives the customer back all that was paid, GST included, once
 * (client, 24-12-2026), and a refunded booking says so everywhere.
 *
 *   npm run smoke:admin-refunds
 *
 * One session is 800, 944 with GST. The package of three is 2400 less a coupon
 * of 200, 2596 with GST: 865.34 + 865.33 + 865.33.
 */
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { PAYABLE, securityWorld } from './security-world.mjs';

const { s, db, made, coupon, pkg, ask, book, settle, cancel, setWallet, remove, w } = await securityWorld();
const run = promisify(execFile);
const paise = (rupees) => Math.round(Number(rupees) * 100);
const adminCancel = (id) => ask(`/admin/bookings/${id}/cancel`, { reason: 'refund smoke' }, 'admin');
const preview = async (id) => (await s.call('GET', `/admin/bookings/${id}/cancel-preview`))?.data;
const wallet = async () => Number((await db.walletAccount.findUnique({ where: { customerId: w.customerId } }))?.balance ?? 0);
const refunds = async (bookingId) =>
  (await db.refund.findMany({ where: { bookingId }, orderBy: { session: { sequence: 'asc' } } })).map((r) => Number(r.amount));
const statusOf = async (id) => (await db.booking.findUnique({ where: { id } })).paymentStatus;
const sessionsOf = async (bookingId) =>
  (await db.bookingSession.findMany({ where: { bookingId }, orderBy: { sequence: 'asc' } })).map((r) => r.status);
const paidPackage = async () => {
  const booking = await book({ packageId: pkg.id, couponCode: coupon.code, weekdays: [1, 3, 5] });
  await settle(booking.id);
  return booking;
};
const ADMIN = 'CANCELLED_BY_ADMIN';

try {
  await s.withAdmin(async () => {
    s.section('a paid single booking');
    await setWallet(0);
    const one = await book();
    await settle(one.id);
    s.check('the dialog is told 944', await preview(one.id), { cancellableSessions: 1, refundAmount: PAYABLE, paid: true });
    const done = await s.call('POST', `/admin/bookings/${one.id}/cancel`, { reason: 'refund smoke' });
    s.check('refunded 944', [done?.data?.refundAmount, done?.data?.paymentStatus], [PAYABLE, 'REFUNDED']);
    s.check('and says so', done?.message, "Cancelled 1 session(s). ₹944.00 refunded to the customer's wallet.");
    s.check('in the wallet, with no goodwill', await wallet(), PAYABLE);
    s.check('one refund row', await refunds(one.id), [PAYABLE]);
    s.check('an audit row', (await db.auditLog.findFirst({ where: { action: 'booking.cancelled', entityId: one.id } }))?.after?.refundAmount, PAYABLE);
    s.check('cannot be paid again', (await ask('/app/customer/payments/wallet', { bookingId: one.id })).status, 409);
    s.check('the apps still read PAID', (await s.call('GET', `/app/customer/bookings/${one.id}`, undefined, 200, 'customer'))?.data?.paymentStatus, 'PAID');

    s.section('a package with a completed session');
    const part = await paidPackage();
    await db.bookingSession.update({ where: { id: part.sessions[0].id }, data: { status: 'COMPLETED' } });
    s.check('the dialog leaves it out', await preview(part.id), { cancellableSessions: 2, refundAmount: 1730.66, paid: true });
    s.check('so does the refund', (await adminCancel(part.id)).data?.refundAmount, 1730.66);
    s.check('statuses', [await statusOf(part.id), await sessionsOf(part.id)], ['PARTIALLY_REFUNDED', ['COMPLETED', ADMIN, ADMIN]]);
    const whole = await paidPackage();
    await adminCancel(whole.id);
    s.check('all three give back 2596 exactly', [await refunds(whole.id), await statusOf(whole.id)], [[865.34, 865.33, 865.33], 'REFUNDED']);
    s.check('the coupon stays used', (await db.coupon.findUnique({ where: { id: coupon.id } })).usedCount, 2);

    s.section('an unpaid booking');
    const unpaid = await book();
    s.check('the dialog says nothing was paid', await preview(unpaid.id), { cancellableSessions: 1, refundAmount: 0, paid: false });
    s.check('no refund', [(await adminCancel(unpaid.id)).data?.refundAmount, await refunds(unpaid.id), await statusOf(unpaid.id)], [0, [], 'UNPAID']);

    s.section('a double click');
    for (let n = 0; n < 5; n += 1) {
      const twice = await book();
      await settle(twice.id);
      await setWallet(0);
      const answers = await Promise.all([adminCancel(twice.id), adminCancel(twice.id), adminCancel(twice.id)]);
      s.check(`round ${n}: one goes through`, answers.map((a) => a.status).sort((a, b) => a - b), [200, 409, 409]);
      s.check('one refund', [await refunds(twice.id), await wallet()], [[PAYABLE], PAYABLE]);
    }

    s.section('the customer cancels a session at the same moment');
    for (let n = 0; n < 5; n += 1) {
      const both = await paidPackage();
      await setWallet(0);
      const answers = await Promise.all([cancel(both.sessions[1].id), adminCancel(both.id)]);
      s.check(`round ${n}: refused, not broken`, answers.every((a) => a.status < 500), true);
      const open = (await sessionsOf(both.id)).filter((status) => status === 'CONFIRMED');
      if (open.length) await adminCancel(both.id);
      s.check('every session refunded once', [await refunds(both.id), await wallet()], [[865.34, 865.33, 865.33], 2596]);
    }

    s.section('a failure in the middle');
    const stuck = await paidPackage();
    await setWallet(99_998_500); // the second credit passes what the column holds
    s.check('it fails', (await adminCancel(stuck.id)).status >= 500, true);
    s.check('and nothing has happened', [await sessionsOf(stuck.id), await refunds(stuck.id), await wallet()], [['CONFIRMED', 'CONFIRMED', 'CONFIRMED'], [], 99_998_500]);
    await setWallet(0);
    s.check('then it goes through', (await adminCancel(stuck.id)).data?.refundAmount, 2596);

    s.section('delete is refused while money is owed');
    const owed = await book();
    await settle(owed.id);
    await db.bookingSession.updateMany({ where: { bookingId: owed.id }, data: { status: ADMIN } });
    const no = await s.call('DELETE', `/admin/bookings/${owed.id}`, undefined, 409);
    s.check('and says how much', no?.error?.message, 'Cannot delete: this booking still has ₹944.00 to give back to the customer.');
    const row = await db.refund.create({ data: { bookingId: owed.id, sessionId: owed.sessions[0].id, amount: PAYABLE, mode: 'SOURCE', status: 'PROCESSING' } });
    const waiting = await s.call('DELETE', `/admin/bookings/${owed.id}`, undefined, 409);
    s.check('a refund in progress too', waiting?.error?.message, 'Cannot delete: this booking still has 1 pending refund(s).');

    s.section('the correction script');
    await db.refund.update({ where: { id: row.id }, data: { status: 'COMPLETED', processedAt: new Date() } });
    const fix = async (...args) => (await run(process.execPath, ['test/fix-refund-status.mjs', ...args])).stdout;
    s.check('a dry run names it', (await fix()).includes(`${owed.code}: refunded 944.00 of 944.00, PAID -> REFUNDED`), true);
    s.check('and writes nothing', await statusOf(owed.id), 'PAID');
    await fix('--write');
    s.check('--write corrects it', await statusOf(owed.id), 'REFUNDED');
    s.check('a second run has nothing to do', (await fix('--write')).startsWith('0 booking(s) corrected'), true);
    await s.call('DELETE', `/admin/bookings/${owed.id}`);

    s.section('every screen agrees with the database');
    const seen = async (path, code) => (await s.call('GET', `${path}&q=${code}`))?.data?.length;
    s.check('Bookings filter', [await seen('/admin/bookings?paymentStatus=REFUNDED', one.code), await seen('/admin/bookings?paymentStatus=PAID', one.code), await seen('/admin/bookings?paymentStatus=PARTIALLY_REFUNDED', part.code)], [1, 0, 1]);
    s.check('booking detail', (await s.call('GET', `/admin/bookings/${part.id}`))?.data?.paymentStatus, 'PARTIALLY_REFUNDED');
    s.check('Transactions filter', [await seen('/admin/payments?status=REFUNDED', one.code), await seen('/admin/payments?status=CAPTURED', one.code), await seen('/admin/payments?status=PARTIALLY_REFUNDED', part.code)], [1, 0, 1]);
    const tx = (await s.call('GET', `/admin/payments?q=${one.code}`))?.data?.[0];
    s.check('Transactions row and file', [tx?.status, (await s.call('GET', `/admin/payments/${tx?.id}`))?.data?.status], ['REFUNDED', 'REFUNDED']);

    const today = (await s.call('GET', '/admin/dashboard/summary'))?.data;
    const [dd, mm, yyyy] = [new Date(Date.now() + 330 * 60_000)].flatMap((d) => [d.getUTCDate(), d.getUTCMonth(), d.getUTCFullYear()]);
    const since = { gte: new Date(Date.UTC(yyyy, mm, dd) - 330 * 60_000) };
    const count = (paymentStatus) => db.booking.count({ where: { paymentStatus, deletedAt: null, createdAt: since } });
    s.check('dashboard bookings', [today?.bookings?.byPaymentStatus?.REFUNDED, today?.bookings?.byPaymentStatus?.PARTIALLY_REFUNDED], [await count('REFUNDED'), await count('PARTIALLY_REFUNDED')]);
    const captured = await db.payment.findMany({ where: { status: 'CAPTURED', createdAt: since }, include: { booking: true } });
    const sumOf = (status) => captured.filter((p) => p.booking.paymentStatus === status).reduce((sum, p) => sum + paise(p.amount), 0);
    const report = (await s.call('GET', `/admin/reports/payments?from=${today?.date}&to=${today?.date}`))?.data;
    const states = Object.fromEntries((report?.rows ?? []).map((r) => [r.status, paise(r.amount)]));
    s.check('report by state', [states.REFUNDED, states.PARTIALLY_REFUNDED, states.CAPTURED ?? 0], ['REFUNDED', 'PARTIALLY_REFUNDED', 'PAID'].map(sumOf));
    const every = await db.payment.aggregate({ where: { createdAt: since }, _sum: { amount: true }, _count: true });
    s.check('no transaction lost or counted twice', [report?.totals?.count, paise(report?.totals?.amount)], [every._count, paise(every._sum.amount)]);
    const back = await db.refund.aggregate({ where: { createdAt: since, status: 'COMPLETED' }, _sum: { amount: true } });
    s.check('report refunds', paise(report?.refunds?.amount), paise(back._sum.amount));

    s.section('who may');
    await s.noToken('GET', `/admin/bookings/${one.id}/cancel-preview`);
    await s.noToken('POST', `/admin/bookings/${one.id}/cancel`, { reason: 'refund smoke' });
    await s.call('GET', `/admin/bookings/${one.id}/cancel-preview`, undefined, 401, 'customer');
    await s.call('POST', '/admin/bookings/00000000-0000-4000-8000-000000000000/cancel', { reason: 'refund smoke' }, 404);
  });
} finally {
  await db.auditLog.deleteMany({ where: { entityId: { in: made }, action: { startsWith: 'booking.' } } });
  await remove();
}

s.done();
