/**
 * Only dates inside the trainer's availability can be booked (client,
 * 15-12-2026) — for every session of the package. `GET /slots/dates`,
 * `GET /slots` and `POST /bookings` must give the same answer.
 *
 *   npm run smoke:package-dates
 */
import { smoke, day } from './smoke-harness.mjs';
import { createWorld, removeWorld } from './trainer-app-fixture.mjs';

const s = smoke();
const stamp = String(Date.now()).slice(-9);
const FIRST = 1;
const LAST = 9; // Published for days 1-9 from today, noon to 2 pm.
const utc = (offset) => new Date(`${day(offset)}T00:00:00.000Z`);
const printed = (offset) => day(offset).split('-').reverse().join('-');
const range = (from, to) => Array.from({ length: to - from + 1 }, (_, i) => printed(from + i));

let w;
let mobile;
let pack;

await s.cleanup(async (db) => {
  w = await createWorld(db, stamp, `9${stamp}`);
  mobile = (await db.user.findUnique({ where: { id: w.customerUserId } })).mobile;
  await db.bookingSession.deleteMany({ where: { bookingId: w.bookingId, sequence: { gt: 2 }, assignments: { none: {} } } });
  await db.availabilityRule.createMany({
    data: [0, 1, 2, 3, 4, 5, 6].flatMap((weekday) =>
      [720, 780].map((startMinute) => ({
        instructorId: w.trainerId,
        rangeId: '11111111-1111-4111-8111-111111111113',
        weekday,
        startMinute,
        endMinute: startMinute + 60,
        effectiveFrom: utc(FIRST),
        effectiveTo: utc(LAST),
      }))),
  });
  pack = await db.package.create({
    data: {
      name: `Smoke 1+1 ${stamp}`,
      sessionCount: 1,
      freeSessionCount: 1,
      validityDays: 30,
      percentAdjust: 0,
      services: { create: { serviceId: w.serviceId } },
    },
  });
});

const made = [];
try {
  const sent = await s.call('POST', '/auth/otp/send', { mobile }, 200, 'none');
  const seen = await s.call('POST', '/auth/otp/verify', { mobile, code: sent?.data?.devCode }, 200, 'none');
  s.setToken('customer', seen?.data?.accessToken);

  const base = `serviceId=${w.serviceId}&addressId=${w.addressId}&instructorId=${w.trainerId}`;
  const get = (path, expect = 200) => s.call('GET', `/app/customer/${path}`, undefined, expect, 'customer');
  const book = (offset, expect, extra = {}) =>
    s.call('POST', '/app/customer/bookings', {
      serviceId: w.serviceId, addressId: w.addressId, instructorId: w.trainerId,
      sessionDate: day(offset), fromMinute: 720, ...extra,
    }, expect, 'customer');

  s.section('one session — exactly the published days');
  s.check('open dates', (await get(`slots/dates?${base}`))?.data, range(FIRST, LAST));

  s.section('two weekly sessions — both must be published');
  const two = `${base}&packageId=${pack.id}`;
  s.check('only starts whose second week fits', (await get(`slots/dates?${two}`))?.data, range(FIRST, LAST - 7));
  s.check('a fitting day has its times', (await get(`slots?${two}&date=${day(1)}`))?.data?.map((x) => x.fromMinute), [720, 780]);
  s.check('a day whose second week is closed has none', (await get(`slots?${two}&date=${day(3)}`))?.data, []);

  s.section('the booking refuses what the calendar greys out');
  const refused = await book(3, 400, { packageId: pack.id });
  s.check('it names the missing date', JSON.stringify(refused).includes(printed(10)), true);
  await book(LAST + 1, 400);
  const ok = await book(1, 201, { packageId: pack.id });
  made.push(ok?.data?.id);
  s.check('two sessions made', ok?.data?.sessions?.length, 2);

  s.section('each new session gets a Start OTP and a different End OTP');
  s.check('the create answer carries neither', /checkInOtp|checkOutOtp/.test(JSON.stringify(ok)), false);
  const rows = await s.cleanup((db) => db.bookingSession.findMany({ where: { bookingId: ok?.data?.id } }));
  for (const row of rows) {
    s.check('both four digits', [row.checkInOtp, row.checkOutOtp].every((x) => /^\d{4}$/.test(x ?? '')), true);
    s.check('not the same code', row.checkInOtp === row.checkOutOtp, false);
  }

  s.section('a time taken on the second day closes the first');
  s.check('the break of 15 closes 13:00 with it', (await get(`slots?${two}&date=${day(1)}`))?.data, []);
  await s.cleanup((db) => db.instructorProfile.update({ where: { id: w.trainerId }, data: { sessionGapMin: 0 } }));
  s.check('with no break, 13:00 is all that is left', (await get(`slots?${two}&date=${day(1)}`))?.data?.map((x) => x.fromMinute), [780]);

  s.section('guards');
  await get(`slots/dates?serviceId=${w.serviceId}`, 400);
  await s.noToken('GET', `/app/customer/slots/dates?${base}`);
} finally {
  await s.cleanup(async (db) => {
    const users = [w.trainerUserId, w.customerUserId];
    for (const bookingId of made.filter(Boolean)) {
      await db.bookingStatusHistory.deleteMany({ where: { bookingId } });
      await db.bookingSession.deleteMany({ where: { bookingId } });
      await db.booking.deleteMany({ where: { id: bookingId } });
    }
    await db.package.deleteMany({ where: { id: pack?.id } });
    await db.availabilityRule.deleteMany({ where: { instructorId: w.trainerId } });
    await db.walletTransaction.deleteMany({ where: { account: { customerId: w.customerId } } });
    await db.walletAccount.deleteMany({ where: { customerId: w.customerId } });
    await db.refreshToken.deleteMany({ where: { userId: { in: users } } });
    await db.otpRequest.deleteMany({ where: { mobile: { in: [w.mobile, mobile] } } });
    await removeWorld(db, w);
    s.check('nothing left behind', await db.user.count({ where: { id: { in: users } } }), 0);
  });
}
s.done();
