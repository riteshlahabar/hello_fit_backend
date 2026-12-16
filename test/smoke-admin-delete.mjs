/**
 * Admin delete for customers, trainers and bookings (client, 16-12-2026).
 * Bookings go first, then the account. Every row here is the suite's own.
 *
 *     npm run smoke:admin-delete
 */
import { smoke, randomMobile } from './smoke-harness.mjs';

const s = smoke();
const tag = String(Date.now()).slice(-8);
const reason = { reason: 'Smoke delete' };
const solo = { mobile: randomMobile(), email: `del-${tag}@hellofit.test` };
const dual = { mobile: randomMobile() };
const ids = {};

// One customer with a booking, and one person who is customer and trainer.
await s.cleanup(async (db) => {
  const service = await db.service.findFirstOrThrow({ select: { id: true } });
  const soloUser = await db.user.create({
    data: {
      ...solo,
      roles: ['CUSTOMER'],
      customerProfile: { create: { name: 'Del Solo', referralCode: `DA${tag}` } },
    },
    include: { customerProfile: true },
  });
  const dualUser = await db.user.create({
    data: {
      ...dual,
      roles: ['CUSTOMER', 'INSTRUCTOR'],
      customerProfile: { create: { name: 'Del Dual', referralCode: `DB${tag}` } },
      instructorProfile: { create: { name: 'Del Dual' } },
    },
    include: { customerProfile: true, instructorProfile: true },
  });
  ids.users = [soloUser.id, dualUser.id];
  ids.customer = soloUser.customerProfile.id;
  ids.dualCustomer = dualUser.customerProfile.id;
  ids.trainer = dualUser.instructorProfile.id;

  const address = await db.address.create({
    data: { customerId: ids.customer, label: 'Home', line1: 'Smoke', pincode: '411001' },
  });
  const booking = await db.booking.create({
    data: {
      code: `DEL${tag}`,
      customerId: ids.customer,
      serviceId: service.id,
      addressId: address.id,
      grossAmount: 500,
      payable: 500,
      sessions: {
        create: {
          serviceId: service.id,
          addressId: address.id,
          instructorId: ids.trainer,
          sessionDate: new Date('2099-01-01T00:00:00Z'),
          fromMinute: 600,
          toMinute: 660,
          durationMin: 60,
          sessionValue: 500,
          status: 'CONFIRMED',
        },
      },
    },
  });
  ids.booking = booking.id;
});

try {
  await s.withAdmin(async () => {
    const del = (what, id, expect = 200, body = reason) =>
      s.call('DELETE', `/admin/${what}/${id}`, body, expect);

    s.section('a reason is compulsory');
    await del('customers', ids.customer, 400, {});
    await del('bookings', ids.booking, 400, { reason: '   ' });

    s.section('bookings go first');
    const c = await del('customers', ids.customer, 409);
    s.check('customer message', c?.error?.message,
      'This customer has 1 booking(s). First delete the bookings, then delete the customer.');
    const t = await del('instructors', ids.trainer, 409);
    s.check('trainer message', t?.error?.message,
      'This trainer has 1 booking(s). First delete the bookings, then delete the trainer.');

    s.section('an open booking is cancelled before it is deleted');
    const open = await del('bookings', ids.booking, 409);
    s.check('says cancel first', open?.error?.message,
      'This booking has 1 open session(s). First cancel the booking, then delete it.');
    await s.call('POST', `/admin/bookings/${ids.booking}/cancel`, reason);
    await del('bookings', ids.booking);
    await s.call('GET', `/admin/bookings/${ids.booking}`, undefined, 404);
    await del('bookings', ids.booking, 404);
    const listed = await s.call('GET', `/admin/bookings?q=DEL${tag}`);
    s.check('booking off the list', listed?.data?.length, 0);

    s.section('money holds a customer');
    await s.cleanup((db) =>
      db.walletAccount.create({ data: { customerId: ids.customer, balance: 50 } }));
    const held = await del('customers', ids.customer, 409);
    s.check('names the wallet', /wallet balance/.test(held?.error?.message ?? ''), true);
    await s.cleanup((db) => db.walletAccount.deleteMany({ where: { customerId: ids.customer } }));

    s.section('customer deleted, number and email free again');
    await del('customers', ids.customer);
    await del('customers', ids.customer, 404);
    await s.call('POST', `/admin/customers/${ids.customer}/status`,
      { status: 'ACTIVE', reason: 'reopen' }, 404);
    const gone = await s.call('GET', `/admin/customers?q=${solo.mobile}`);
    s.check('customer off the list', gone?.data?.length, 0);
    const again = await s.loginCustomer(solo.mobile);
    ids.users.push(again.user?.id);
    s.check('registers as a new account', again.user?.isNewAccount, true);

    s.section('trainer deleted, the same person stays a customer');
    await del('instructors', ids.trainer);
    await s.call('GET', `/admin/instructors/${ids.trainer}`, undefined, 404);
    const kept = await s.call('GET', `/admin/customers/${ids.dualCustomer}`);
    s.check('customer half untouched', kept?.data?.user?.mobile, dual.mobile);
  });

  await s.cleanup(async (db) => {
    const user = await db.user.findUnique({
      where: { mobile: dual.mobile },
      include: { instructorProfile: true },
    });
    s.check('trainer role removed', user?.roles, ['CUSTOMER']);
    s.check('trainer profile detached', user?.instructorProfile, null);

    const log = await db.auditLog.findFirst({
      where: { action: 'customer.deleted', entityId: ids.customer },
    });
    s.check('audit keeps the old mobile', log?.before?.mobile, solo.mobile);
    s.check('audit keeps the reason', log?.reason, reason.reason);

    const grants = await db.rolePermission.count({
      where: {
        role: { slug: { not: 'super-admin' } },
        permission: { action: 'delete', module: { in: ['customers', 'instructors', 'bookings'] } },
      },
    });
    s.check('only Super Admin may delete', grants, 0);
  });

  for (const what of ['customers', 'instructors', 'bookings']) {
    await s.noToken('DELETE', `/admin/${what}/${ids.customer}`, reason);
  }
} finally {
  await s.cleanup(async (db) => {
    const trainer = await db.instructorProfile.findUnique({ where: { id: ids.trainer } });
    await db.booking.deleteMany({ where: { id: ids.booking } });
    await db.user.deleteMany({
      where: { id: { in: [...ids.users, trainer?.userId].filter(Boolean) } },
    });
  });
}

s.done();
