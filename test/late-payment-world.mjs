/**
 * What the two `smoke-late-*` suites repeat: a booking whose hold ran out, as
 * `BookingExpiryService` leaves it, the gateway's webhook, and the state a
 * payment left behind.
 *
 * Development gateway only: it signs with the secret in `manual.gateway.ts`.
 */
import { createHmac } from 'node:crypto';
import { BASE } from './smoke-harness.mjs';
import { securityWorld } from './security-world.mjs';

export const HOLD_RAN_OUT = 'Payment not completed within the hold window';
const sign = (text) => createHmac('sha256', 'hellofit-development-only').update(text).digest('hex');

export async function lateWorld() {
  const world = await securityWorld();
  const { s, db, w, stamp, made, ask, book } = world;
  // Every case needs a day of its own; the world publishes only nine.
  await db.availabilityRule.updateMany({ where: { instructorId: w.trainerId }, data: { effectiveTo: new Date(`${s.day(60)}T00:00:00.000Z`) } });

  const order = async (booking) => (await ask('/app/customer/payments/order', { bookingId: booking.id })).data;

  /** An open order on a slot the world's trainer publishes. */
  async function held(offset, extra = {}) {
    const booking = await book({ sessionDate: s.day(offset), fromMinute: 720, instructorId: w.trainerId, ...extra });
    return { ...booking, orderId: (await order(booking))?.orderId };
  }

  /** The hold runs out, without waiting for the minute the job runs in. */
  async function expire(booking) {
    await db.booking.update({ where: { id: booking.id }, data: { paymentStatus: 'FAILED', cancelReason: HOLD_RAN_OUT, holdExpiresAt: null } });
    await db.bookingSession.updateMany({
      where: { bookingId: booking.id, status: 'PENDING_PAYMENT' },
      data: { status: 'CANCELLED_BY_ADMIN', cancelReason: HOLD_RAN_OUT },
    });
    return booking;
  }
  const late = async (offset, extra) => expire(await held(offset, extra));

  async function webhook(booking, event = '') {
    const body = JSON.stringify({
      event: 'payment.captured',
      payload: { payment: { entity: { id: `pay_late_${booking.code}_${stamp}`, order_id: booking.orderId, method: 'upi' } } },
    });
    const res = await fetch(`${BASE}/webhooks/razorpay`, {
      method: 'POST', body,
      headers: { 'content-type': 'application/json', 'x-razorpay-signature': sign(body), 'x-razorpay-event-id': `evt_${booking.code}${event}_${stamp}` },
    });
    return res.status;
  }

  async function verify(booking, who = 'customer') {
    const gatewayPaymentId = `pay_late_${booking.code}_${stamp}`;
    const res = await fetch(`${BASE}/app/customer/payments/verify`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${s.getToken(who)}` },
      body: JSON.stringify({
        bookingId: booking.id, gatewayOrderId: booking.orderId, gatewayPaymentId,
        signature: sign(`${booking.orderId}|${gatewayPaymentId}`), idempotencyKey: `late-${booking.code}-${stamp}`,
      }),
    });
    const json = await res.json().catch(() => ({}));
    return { status: res.status, code: s.errorCode(json), message: json?.error?.message ?? json?.message };
  }

  /** Everything a payment may have left, in one comparable line. */
  async function left({ id }) {
    const row = await db.booking.findUnique({
      where: { id },
      include: { sessions: { orderBy: { sequence: 'asc' } }, invoices: true, refunds: true, payments: { where: { status: 'CAPTURED' } } },
    });
    return {
      booking: row.paymentStatus,
      sessions: [...new Set(row.sessions.map((r) => r.status))].join(),
      captured: row.payments.length, invoices: row.invoices.length,
      refunds: row.refunds.map((r) => `${Number(r.amount)} ${r.mode} ${r.status} ${r.slabApplied}`),
    };
  }
  /** How often this customer was told something. A deleted booking's code is used again, so the code alone could count another's. */
  const told = async ({ code }, eventKey) =>
    db.notificationOutbox.count({ where: { eventKey, channel: 'PUSH', userId: w.customerUserId, body: { contains: code } } });

  /** Another customer's paid session at the same time of the same trainer. */
  async function takeSlot(offset) {
    const other = await held(offset);
    await webhook(other);
    return other;
  }

  const remove = () => world.remove(async () => {
    await db.webhookEvent.deleteMany({ where: { eventId: { endsWith: `_${stamp}` } } });
    await db.auditLog.deleteMany({ where: { entityId: { in: made } } });
  });

  return { ...world, held, expire, late, webhook, verify, left, told, takeSlot, remove };
}
