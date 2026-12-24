/**
 * What the `smoke-security-*` suites share: `session-gap-world`'s approved
 * trainer and customer, both signed in, plus a flat coupon and a 3-session
 * package on the same service, and the few requests every suite repeats.
 *
 * The service costs 800, so with 18% tax one session is 944.
 */
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../dist/generated/prisma/client.js';
import { BASE, smoke, day } from './smoke-harness.mjs';
import { createGapWorld, removeGapWorld } from './session-gap-world.mjs';

export const PRICE = 800;
export const PAYABLE = 944;

const utc = (offset) => new Date(`${day(offset)}T00:00:00.000Z`);

export async function securityWorld() {
  const s = smoke();
  // One client for the whole suite: `s.cleanup` opens a pool per call, and a
  // hundred of those in a minute has the database drop connections.
  const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }) });
  const stamp = String(Date.now()).slice(-9);
  const w = await createGapWorld(db, stamp);
  const made = [];

  async function signIn(who, mobile) {
    const sent = await s.call('POST', '/auth/otp/send', { mobile }, 200, 'none');
    const seen = await s.call('POST', '/auth/otp/verify', { mobile, code: sent?.data?.devCode }, 200, 'none');
    s.setToken(who, seen?.data?.accessToken);
    return seen?.data?.user?.id;
  }

  const extra = {
    coupon: await db.coupon.create({
      data: {
        code: `SEC${stamp}`, discountType: 'FLAT', discountValue: 200,
        validFrom: utc(-1), validTo: utc(30),
      },
    }),
    pkg: await db.package.create({
      data: {
        name: `Security ${stamp}`, sessionCount: 3, validityDays: 30,
        allowedWeekdays: [], services: { create: { serviceId: w.serviceId } },
      },
    }),
  };

  await signIn('customer', w.customerMobile);

  /** One request whose status is an answer, not an assertion. */
  const ask = async (path, body, who = 'customer', method = 'POST', headers = {}) => {
    const res = await fetch(`${BASE}${path}`, {
      method,
      headers: { 'content-type': 'application/json', authorization: `Bearer ${s.getToken(who)}`, ...headers },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    return { status: res.status, data: (await res.json().catch(() => ({})))?.data };
  };

  /** A booking far enough ahead for a full refund, unless told otherwise. */
  async function book(extraBody = {}) {
    const answer = await s.call('POST', '/app/customer/bookings', {
      serviceId: w.serviceId, addressId: w.addressId, sessionDate: day(40), fromMinute: 600, ...extraBody,
    }, 201, 'customer');
    if (answer?.data?.id) made.push(answer.data.id);
    return answer?.data;
  }

  const settle = (bookingId) => ask('/app/customer/payments/dev-settle', { bookingId });
  const cancel = (sessionId, mode) =>
    ask(`/app/customer/sessions/${sessionId}/cancel`, { reason: 'security smoke', ...(mode ? { mode } : {}) });
  const setWallet = (balance) => db.walletAccount.upsert({
    where: { customerId: w.customerId }, create: { customerId: w.customerId, balance }, update: { balance },
  });

  async function remove(body = async () => {}) {
    await body();
    const mine = { bookingId: { in: made } };
    for (const table of ['refund', 'invoice', 'payment']) await db[table].deleteMany({ where: mine });
    await db.booking.updateMany({ where: { id: { in: made } }, data: { packageId: null, couponId: null } });
    await db.packageService.deleteMany({ where: { packageId: extra.pkg.id } });
    await db.package.delete({ where: { id: extra.pkg.id } });
    await db.coupon.delete({ where: { id: extra.coupon.id } });
    s.check('nobody left behind', await removeGapWorld(db, w, made), 0);
    await db.$disconnect();
  }

  return { s, db, w, stamp, made, ...extra, signIn, ask, book, settle, cancel, setWallet, remove };
}
