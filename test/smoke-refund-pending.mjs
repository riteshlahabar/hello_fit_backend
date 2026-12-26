/**
 * A refund the gateway took as pending is finished by its webhook, or by the
 * job when no webhook comes, and the admins are always told of one that
 * failed (26-12-2026). Webhooks go to the API; the job runs in this process
 * over the fake Razorpay.
 *
 *   npm run smoke:refund-pending
 */
import { createHmac } from 'node:crypto';
import { BASE } from './smoke-harness.mjs';
import { inMinutes, refundWorld } from './refund-retry-world.mjs';
import { PAYABLE } from './security-world.mjs';

const { s, db, stamp, pkg, razorpay, apiProcess, paid, cancelWith, state, refundOf, admin, told, remove } = await refundWorld();
const [one, two, three] = [1, 2, 3].map(apiProcess);
const all = (minutes) => Promise.all([one, two, three, one, two].map((p) => p.job.sweep(inMinutes(minutes))));
const sign = (text) => createHmac('sha256', 'hellofit-development-only').update(text).digest('hex');
const sent = (b) => [razorpay.posts(b.pay).length, razorpay.given(b.pay)];
const ONCE = [1, [PAYABLE * 100]];
const FAILED = 'The payment provider could not complete it.';
const NAME = `smoke_no_bell_${stamp}`;

/** As https://razorpay.com/docs/webhooks/payloads/refunds/ shows them. */
async function deliver(status, refund, { tag = '', header = true, ...changed } = {}) {
  const entity = { id: refund.gatewayRefundId, entity: 'refund', amount: 94400, currency: 'INR', payment_id: refund.send.gatewayPaymentId, notes: [], status, ...changed };
  const body = JSON.stringify({
    entity: 'event', event: `refund.${status}`, contains: ['refund', 'payment'],
    payload: { refund: { entity }, payment: { entity: { id: entity.payment_id, entity: 'payment', status: 'captured' } } }, created_at: Number(stamp),
  });
  const headers = { 'content-type': 'application/json', 'x-razorpay-signature': sign(body) };
  if (header) headers['x-razorpay-event-id'] = `evt_${refund.id}${status}${tag}_${stamp}`;
  const res = await fetch(`${BASE}/webhooks/razorpay`, { method: 'POST', body, headers });
  return [res.status, (await res.json())?.data];
}
const TAKEN = [201, { received: true, duplicate: false }];

async function pending(extra) {
  const booking = await paid(extra);
  razorpay.plan(booking.pay, 'pending', 'pending', 'pending');
  await cancelWith(one, booking);
  return booking;
}

/** From here on nobody can write a refund bell for this booking. */
async function breakBell({ code }) {
  await db.$executeRawUnsafe(`CREATE FUNCTION ${NAME}() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
    IF NEW.event_key = 'refund.failed' AND NEW.body LIKE '%${code}%' THEN RAISE EXCEPTION 'no bell'; END IF; RETURN NEW; END $$`);
  await db.$executeRawUnsafe(`CREATE TRIGGER ${NAME} BEFORE INSERT ON in_app_notifications FOR EACH ROW EXECUTE FUNCTION ${NAME}()`);
}
const mendBell = () => db.$executeRawUnsafe(`DROP FUNCTION IF EXISTS ${NAME}() CASCADE`);

try {
  const accounts = await admin('accounts');
  const bells = async (b) => (await told(accounts, b)).map((n) => n.body);
  const bell = (b, reason = FAILED) => [`₹944.00 for ${b.code} was not sent back. ${reason}`];

  s.section('no webhook: the job asks');
  const slow = await pending();
  s.check('on its way', await state(slow), ['PROCESSING 1 waits PAID']);
  await all(50);
  s.check('not asked before an hour', razorpay.lookups(slow.pay), 0);
  await all(61);
  s.check('asked once, still pending', [await state(slow), razorpay.lookups(slow.pay)], [['PROCESSING 1 waits PAID'], 1]);
  razorpay.finish(slow.pay, 'processed');
  razorpay.blind(slow.pay, 1);
  await all(130);
  s.check('it cannot ask: nothing changes', await state(slow), ['PROCESSING 1 waits PAID']);
  await all(200);
  s.check('done, and never sent again', [await state(slow), sent(slow)], [['COMPLETED 1 ended REFUNDED'], ONCE]);
  s.check('with its time', (await refundOf(slow)).processedAt instanceof Date, true);

  const broke = await pending();
  razorpay.finish(broke.pay, 'failed');
  await all(61);
  s.check('failed there: the booking stays paid', [await state(broke), (await refundOf(broke)).overrideReason], [['FAILED 1 ended PAID'], FAILED]);
  s.check('told once', await bells(broke), bell(broke));
  await all(90_000);
  s.check('not sent again', [await state(broke), sent(broke)], [['FAILED 1 ended PAID'], ONCE]);

  s.section('one that was left on its way before this was built');
  const left = await pending();
  await db.refundSend.update({ where: { refundId: (await refundOf(left)).id }, data: { nextTryAt: null } });
  razorpay.finish(left.pay, 'processed');
  await one.job.sweep(inMinutes(1));
  s.check('is finished too', await state(left), ['COMPLETED 1 ended REFUNDED']);

  s.section('the webhook');
  const quick = await pending();
  const refund = await refundOf(quick);
  s.check('refund.processed finishes it', [await deliver('processed', refund), await state(quick)], [TAKEN, ['COMPLETED 1 ended REFUNDED']]);
  s.check('a failed one that comes after changes nothing', [await deliver('failed', refund), await state(quick), await bells(quick)], [TAKEN, ['COMPLETED 1 ended REFUNDED'], []]);
  const bad = await pending();
  const badRefund = await refundOf(bad);
  s.check('refund.failed', [await deliver('failed', badRefund), await state(bad), await bells(bad)], [TAKEN, ['FAILED 1 ended PAID'], bell(bad)]);
  s.check('a second event of it tells nobody again', [await deliver('failed', badRefund, { tag: 'b' }), (await bells(bad)).length], [TAKEN, 1]);

  s.section('what is not ours is ignored');
  const mine = await pending();
  const it = await refundOf(mine);
  const onItsWay = ['PROCESSING 1 waits PAID'];
  s.check('an unknown refund', [await deliver('processed', it, { tag: 1, id: 'rfnd_unknown' }), await state(mine)], [TAKEN, onItsWay]);
  s.check('of another payment', [await deliver('processed', it, { tag: 2, payment_id: 'pay_other' }), await state(mine)], [TAKEN, onItsWay]);
  s.check('one with no refund in it', [await deliver('created', it), await state(mine)], [TAKEN, onItsWay]);
  const old = await paid();
  const oldRefund = await db.refund.create({ data: { bookingId: old.id, amount: PAYABLE, mode: 'SOURCE', status: 'PROCESSING', gatewayRefundId: `rfnd_old_${stamp}` } });
  s.check('one from before refunds were sent by the job', [await deliver('failed', { ...oldRefund, send: { gatewayPaymentId: old.pay } }), await state(old), await bells(old)], [TAKEN, ['PROCESSING - ended PAID'], []]);

  s.section('two refunds of one payment, with no event id');
  const pack = await paid({ packageId: pkg.id, weekdays: [1, 3, 5] });
  razorpay.plan(pack.pay, 'pending', 'pending', 'ok');
  for (const n of [0, 1, 2]) await cancelWith(one, pack, { n });
  const halves = await db.refund.findMany({ where: { bookingId: pack.id }, include: { send: true }, orderBy: { createdAt: 'asc' } });
  s.check('each is its own event', [await deliver('processed', halves[0], { header: false }), await deliver('processed', halves[1], { header: false })], [TAKEN, TAKEN]);
  s.check('all given back', await state(pack), Array(3).fill('COMPLETED 1 ended REFUNDED'));

  s.section('the webhook and the job in the same moment');
  for (let n = 0; n < 5; n += 1) {
    const both = await pending();
    const row = await refundOf(both);
    razorpay.finish(both.pay, 'failed');
    await Promise.all([deliver('failed', row), deliver('failed', row, { tag: 'x' }), all(61)]);
    s.check(`round ${n}: failed once, told once`, [await state(both), await bells(both)], [['FAILED 1 ended PAID'], bell(both)]);
  }

  s.section('the server stops, or the bell cannot be written');
  const REFUSED = 'The payment has been fully refunded already.';
  const lost = await paid();
  razorpay.plan(lost.pay, REFUSED, REFUSED);
  await breakBell(lost);
  await cancelWith(one, lost);
  s.check('no bell, so not given up either', [await state(lost), await bells(lost)], [['PENDING 1 waits PAID'], []]);
  await mendBell();
  await all(16);
  s.check('told when it can be', [await state(lost), await bells(lost), razorpay.given(lost.pay)], [['FAILED 2 ended PAID'], bell(lost, REFUSED), []]);
  const later = await pending();
  await breakBell(later);
  s.check('the webhook is answered all the same', [await deliver('failed', await refundOf(later)), await state(later)], [TAKEN, onItsWay]);
  await mendBell();
  razorpay.finish(later.pay, 'failed');
  await all(61);
  s.check('and the job tells', [await state(later), await bells(later)], [['FAILED 1 ended PAID'], bell(later)]);
} finally {
  await mendBell();
  await db.webhookEvent.deleteMany({ where: { payload: { path: ['created_at'], equals: Number(stamp) } } });
  await remove();
}

s.done();
