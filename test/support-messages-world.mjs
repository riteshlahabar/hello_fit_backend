/**
 * Two customers with one booking each, and small helpers, for
 * `smoke-support-messages.mjs`. `send` picks the caller's address, because the
 * route's rate limit is per address.
 */
import * as bcrypt from 'bcryptjs';
import { BASE } from './smoke-harness.mjs';
import { createProvider, removeProvider } from './provider-search-fixture.mjs';

let nextIp = 0;
/** A fresh caller each time, so only the rate limit test meets the limit. */
export const freshIp = () => `10.${process.pid % 250}.${Math.floor(nextIp / 250)}.${(nextIp++ % 250) + 1}`;

export async function send(body, { token, ip = freshIp() } = {}) {
  const res = await fetch(`${BASE}/support/messages`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-forwarded-for': ip,
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify(body),
  });
  const json = await res.json().catch(() => ({}));
  return { status: res.status, json, details: json?.error?.details };
}

export async function createSupportWorld(db, mobiles) {
  const stamp = String(Date.now()).slice(-6);
  const trainer = await createProvider(db, stamp);
  const customers = [];
  for (const [i, mobile] of mobiles.entries()) {
    const user = await db.user.findFirstOrThrow({ where: { mobile } });
    const customer = await db.customerProfile.findFirstOrThrow({ where: { userId: user.id } });
    const address = await db.address.create({
      data: { customerId: customer.id, label: 'Home', line1: 'Fixture Lane', pincode: '411045' },
    });
    const booking = await db.booking.create({
      data: {
        code: `HF-SUP-${stamp}-${i}`,
        customerId: customer.id,
        serviceId: trainer.serviceId,
        addressId: address.id,
        grossAmount: 900,
        payable: 900,
        paymentStatus: 'PAID',
      },
    });
    customers.push({ mobile, userId: user.id, customerId: customer.id, bookingId: booking.id, code: booking.code });
  }
  return { stamp, trainer, customers };
}

export async function removeSupportWorld(db, w, ids) {
  await db.supportMessage.deleteMany({ where: { name: { contains: w.stamp } } });
  await db.auditLog.deleteMany({ where: { entityType: 'SupportMessage', entityId: { in: ids } } });
  await db.inAppNotification.deleteMany({ where: { eventKey: 'support.message_received' } });
  for (const c of w.customers) {
    await db.booking.deleteMany({ where: { id: c.bookingId } });
    await db.address.deleteMany({ where: { customerId: c.customerId } });
    await db.customerProfile.deleteMany({ where: { id: c.customerId } });
    await db.refreshToken.deleteMany({ where: { userId: c.userId } });
    await db.otpRequest.deleteMany({ where: { mobile: c.mobile } });
    await db.user.deleteMany({ where: { id: c.userId } });
  }
  await removeProvider(db, w.trainer);
}

/** An admin of one built-in role; returns its id and token. */
export async function addAdmin(db, slug) {
  const email = `smoke-${slug}-${Date.now()}@hellofit.test`;
  const password = `Smoke!${Math.random().toString(36).slice(2)}A1`;
  const role = await db.role.findFirstOrThrow({ where: { slug } });
  const admin = await db.adminUser.create({
    data: { email, name: `Smoke ${slug}`, passwordHash: await bcrypt.hash(password, 10), roleId: role.id },
  });
  const login = await fetch(`${BASE}/admin/auth/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-forwarded-for': freshIp() },
    body: JSON.stringify({ email, password }),
  }).then((r) => r.json());
  return { id: admin.id, token: login?.data?.accessToken ?? '' };
}

export async function removeAdmin(db, id) {
  await db.inAppNotification.deleteMany({ where: { adminUserId: id } });
  await db.refreshToken.deleteMany({ where: { adminUserId: id } });
  await db.adminUser.delete({ where: { id } });
}
