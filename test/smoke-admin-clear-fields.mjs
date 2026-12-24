/**
 * What the admin panel's edit forms lean on (24-12-2026): an optional field
 * sent as null is cleared, a date of birth after today is refused for a
 * customer and a trainer alike, and the admin token carries the name and role
 * the header prints.
 *
 * Run: `npm run smoke:admin-clear-fields` (needs NODE_ENV=development for devCode).
 */
import { day, smoke } from './smoke-harness.mjs';

const s = smoke();
const STAMP = String(Date.now()).slice(-8);
const FUTURE = 'dob cannot be in the future';
const ddMmYyyy = (iso) => iso.split('-').reverse().join('-');
const made = { mobiles: [] };

const customer = await s.loginCustomer();
made.mobiles.push(customer.mobile);
await s.call('PATCH', '/app/customer/profile', { name: 'Clear Smoke' }, 200, 'customer');

s.section('a customer cannot save a date of birth after today');
const ahead = await s.call('PATCH', '/app/customer/profile', { dob: day(1) }, 400, 'customer');
s.check('the reason names the field', ahead?.error?.details, [FUTURE]);
await s.call('PATCH', '/app/customer/profile', { dob: day(0) }, 200, 'customer');
await s.call('PATCH', '/app/customer/profile', { dob: '1994-03-11' }, 200, 'customer');

s.section('nor a trainer, in either date format');
const trainer = await s.loginCustomer();
made.mobiles.push(trainer.mobile);
await s.call('POST', '/app/instructor/apply', { name: 'Clear Trainer' }, 201, 'customer');
const sent = await s.call('POST', '/auth/otp/send', { mobile: trainer.mobile }, 200, 'none');
const again = await s.call(
  'POST',
  '/auth/otp/verify',
  { mobile: trainer.mobile, code: sent?.data?.devCode },
  200,
  'none',
);
s.setToken('instructor', again?.data?.accessToken);
for (const dob of [day(1), ddMmYyyy(day(1))]) {
  const refused = await s.call('PATCH', '/app/instructor/profile', { dob }, 400, 'instructor');
  s.check(`trainer dob ${dob} refused by name`, refused?.error?.details, [FUTURE]);
}
await s.call('PATCH', '/app/instructor/profile', { dob: '12-05-1994' }, 200, 'instructor');

await s.withAdmin(async () => {
  s.section('the admin token names its holder');
  const claims = JSON.parse(Buffer.from(s.getToken().split('.')[1], 'base64url'));
  s.check('has a name', claims.name?.length > 0, true);
  s.check('has the role as people read it', claims.roleName, 'Super Admin');
  s.check('and still the slug', claims.role, 'super-admin');

  s.section('customer: every optional field clears');
  const [row] = (await s.call('GET', `/admin/customers?q=${customer.mobile}`))?.data ?? [];
  const path = `/admin/customers/${row?.id}`;
  await s.call('PATCH', path, { dob: day(1) }, 400);
  await s.call('PATCH', path, { gender: 'FEMALE', goal: 'g', healthNotes: 'h' });
  await s.call('PATCH', path, { gender: null, dob: null, goal: null, healthNotes: null });
  const { gender, dob, goal, healthNotes } = (await s.call('GET', path))?.data ?? {};
  s.check('cleared', [gender, dob, goal, healthNotes], ['UNDISCLOSED', null, null, null]);

  s.section('masters and admin users');
  const city = (await s.call('POST', '/admin/masters/cities',
    { name: `Clear City ${STAMP}`, state: 'MH', launchDate: day(5) }, 201))?.data;
  const branch = (await s.call('POST', '/admin/masters/branches',
    { cityId: city?.id, name: `Clear Branch ${STAMP}`, address: 'a' }, 201))?.data;
  const area = (await s.call('POST', '/admin/masters/areas',
    { cityId: city?.id, name: `Clear Area ${STAMP}`, branchId: branch?.id, launchDate: day(5) }, 201))?.data;
  const roles = (await s.call('GET', '/admin/roles'))?.data ?? [];
  const role = (await s.call('POST', '/admin/roles',
    { name: `Clear Role ${STAMP}`, slug: `clear-role-${STAMP}`, description: 'd' }, 201))?.data;
  const staff = (await s.call('POST', '/admin/admin-users', {
    email: `clear.${STAMP}@hellofit.test`,
    name: 'Clear Staff',
    mobile: '9876500000',
    password: `Aa1!${STAMP}${STAMP}`,
    roleId: roles.find((r) => r.slug !== 'super-admin')?.id,
    branchId: branch?.id,
  }, 201))?.data;
  Object.assign(made, { city, branch, area, role, staff });

  const clears = async (label, url, body) => {
    const saved = (await s.call('PATCH', url, body))?.data ?? {};
    s.check(`${label} cleared`, Object.keys(body).map((k) => saved[k]), Object.keys(body).map(() => null));
  };
  await clears('city', `/admin/masters/cities/${city?.id}`, { state: null, launchDate: null });
  await clears('area', `/admin/masters/areas/${area?.id}`, { branchId: null, launchDate: null });
  await clears('branch', `/admin/masters/branches/${branch?.id}`, { address: null });
  await clears('admin user', `/admin/admin-users/${staff?.id}`, { mobile: null, branchId: null });
  await clears('role', `/admin/roles/${role?.id}`, { description: null });

  s.section('a capped percentage coupon can become a flat one');
  made.coupon = (await s.call('POST', '/admin/coupons', {
    code: `CLR${STAMP}`, discountType: 'PERCENT', discountValue: 10, maxDiscount: 300,
    usageLimit: 5, perCustomerLimit: 1, description: 'd', validFrom: day(0), validTo: day(5),
  }, 201))?.data;
  const coupon = `/admin/coupons/${made.coupon?.id}`;
  await s.call('PATCH', coupon, { discountType: 'FLAT' }, 400);
  const flat = (await s.call('PATCH', coupon, { discountType: 'FLAT', maxDiscount: null }))?.data;
  s.check('flat, no ceiling', [flat?.discountType, flat?.maxDiscount], ['FLAT', null]);
  await clears('coupon', coupon, { usageLimit: null, perCustomerLimit: null, description: null });
});

await s.cleanup(async (db) => {
  const byId = (row) => ({ where: { id: row?.id ?? '00000000-0000-4000-8000-000000000000' } });
  await db.coupon.deleteMany(byId(made.coupon));
  await db.adminUser.deleteMany(byId(made.staff));
  await db.role.deleteMany(byId(made.role));
  await db.serviceArea.deleteMany(byId(made.area));
  await db.branch.deleteMany(byId(made.branch));
  await db.city.deleteMany(byId(made.city));
  await db.user.deleteMany({ where: { mobile: { in: made.mobiles } } });
});
s.done();
