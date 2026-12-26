/**
 * The gateway's own report of a payment (25-12-2026): settled once however it
 * arrives, and one we could not process is refused, so that it is sent again
 * and settles then. Takes about 20 seconds: the failure is a real timeout.
 *
 * Development gateway only: it signs with the secret in `manual.gateway.ts`.
 *
 *   npm run smoke:payment-webhook
 */
import { createHmac } from 'node:crypto';
import { BASE } from './smoke-harness.mjs';
import { securityWorld } from './security-world.mjs';

const { s, db, stamp, book, ask, remove } = await securityWorld();
const sign = (text) => createHmac('sha256', 'hellofit-development-only').update(text).digest('hex');
const order = async (booking) => (await ask('/app/customer/payments/order', { bookingId: booking.id })).data;
const invoices = (booking) => db.invoice.count({ where: { bookingId: booking.id } });
const statusOf = async (booking) => (await db.booking.findUnique({ where: { id: booking.id } })).paymentStatus;

async function deliver(tag, orderId, signature) {
  const body = JSON.stringify({
    event: 'payment.captured',
    payload: { payment: { entity: { id: `pay_hook_${tag}_${stamp}`, order_id: orderId, method: 'upi' } } },
  });
  const res = await fetch(`${BASE}/webhooks/razorpay`, {
    method: 'POST', body,
    headers: { 'content-type': 'application/json', 'x-razorpay-signature': signature ?? sign(body), 'x-razorpay-event-id': `evt_${tag}_${stamp}` },
  });
  return { status: res.status, data: (await res.json().catch(() => ({})))?.data };
}

/** Holds the invoice numbers until told to stop, so that no payment can settle. */
async function blockInvoices() {
  let release;
  const released = new Promise((resolve) => { release = resolve; });
  let done;
  await new Promise((held) => {
    done = db.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended('invoice-number', 0))`;
      held();
      await released;
    }, { timeout: 40_000 });
  });
  return () => { release(); return done; };
}

try {
  s.section('one webhook');
  const one = await book();
  const first = await order(one);
  s.check('a wrong signature is refused', (await deliver('one', first.orderId, 'no')).status, 400);
  s.check('the right one settles', [(await deliver('one', first.orderId)).status, await statusOf(one)], [201, 'PAID']);
  s.check('a repeat is only acknowledged', (await deliver('one', first.orderId)).data, { received: true, duplicate: true });
  s.check('one invoice', await invoices(one), 1);

  s.section('the webhook and the app in the same moment');
  for (let n = 0; n < 5; n += 1) {
    const booking = await book();
    const { orderId } = await order(booking);
    const gatewayPaymentId = `pay_hook_both${n}_${stamp}`;
    const [hook, app] = await Promise.all([
      deliver(`both${n}`, orderId),
      ask('/app/customer/payments/verify', { bookingId: booking.id, gatewayOrderId: orderId, gatewayPaymentId, signature: sign(`${orderId}|${gatewayPaymentId}`) }),
    ]);
    s.check(`round ${n}: neither breaks`, [hook.status, app.status === 201 || app.status === 409], [201, true]);
    s.check('paid, with one invoice', [await statusOf(booking), await invoices(booking)], ['PAID', 1]);
  }

  s.section('one we could not process');
  const late = await book();
  const { orderId } = await order(late);
  const unblock = await blockInvoices();
  const waiting = deliver('late', orderId);
  // Past the 15 s of `QUEUED_TRANSACTION`: it gets the lock too late to commit.
  await new Promise((resolve) => { setTimeout(resolve, 16_000); });
  await unblock();
  const failed = await waiting;
  s.check('is refused, so it is sent again', failed.status, 503);
  s.check('nothing of it is left', [await statusOf(late), await invoices(late)], ['UNPAID', 0]);
  s.check('sent again it settles', [(await deliver('late', orderId)).status, await statusOf(late), await invoices(late)], [201, 'PAID', 1]);
} finally {
  await remove(() => db.webhookEvent.deleteMany({ where: { eventId: { endsWith: `_${stamp}` } } }));
}

s.done();
