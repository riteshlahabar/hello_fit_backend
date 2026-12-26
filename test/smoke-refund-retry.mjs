/**
 * A gateway refund that failed or was interrupted is sent again, and never
 * twice (client, 26-12-2026). The gateway is a fake one in this process that
 * would gladly refund twice; see `fake-razorpay.mjs`.
 *
 * Takes up to a minute more, for the one the API's own job sends.
 *
 *   npm run smoke:refund-retry
 */
import { inMinutes, refundWorld } from './refund-retry-world.mjs';
import { PAYABLE } from './security-world.mjs';

const { s, db, pkg, razorpay, apiProcess, paid, cancelWith, state, refundOf, admin, told, remove } = await refundWorld();
const WHOLE = [PAYABLE * 100];
const NO_BALANCE = 'Your account does not have enough balance to carry out the refund operation.';
const one = apiProcess();
const keys = (b) => razorpay.posts(b.pay).map((p) => p.key);
const amounts = (b) => razorpay.given(b.pay);

try {
  const accounts = await admin('accounts');
  const support = await admin('support-agent');

  s.section('goes through at once');
  const fine = await paid();
  await cancelWith(one, fine);
  s.check('one try', [await state(fine), amounts(fine)], [['COMPLETED 1 ended REFUNDED'], WHOLE]);
  const [post] = razorpay.posts(fine.pay);
  const { id } = await refundOf(fine);
  s.check('with our id, a receipt and a key', [post.body, post.key], [{ amount: 94400, notes: { refundId: id }, receipt: id }, `${id}-1`]);

  s.section('refused twice, then taken');
  const poor = await paid();
  razorpay.plan(poor.pay, NO_BALANCE, NO_BALANCE);
  await cancelWith(one, poor);
  s.check('failed, the booking still paid', [await state(poor), (await refundOf(poor)).overrideReason], [['FAILED 1 waits PAID'], NO_BALANCE]);
  await one.job.sweep(inMinutes(4));
  s.check('not before 5 minutes', keys(poor).length, 1);
  await one.job.sweep(inMinutes(6));
  s.check('refused again', await state(poor), ['FAILED 2 waits PAID']);
  await one.job.sweep(inMinutes(30));
  s.check('30 minutes this time', keys(poor).length, 2);
  await one.job.sweep(inMinutes(37));
  s.check('taken', [await state(poor), amounts(poor), (await refundOf(poor)).overrideReason], [['COMPLETED 3 ended REFUNDED'], WHOLE, null]);
  s.check('a new key after each clear no', new Set(keys(poor)).size, 3);
  s.check('nobody is told', (await told(accounts, poor)).length, 0);

  s.section('the money went, the answer did not come');
  const lost = await paid();
  razorpay.plan(lost.pay, 'lost');
  await cancelWith(one, lost);
  s.check('recorded as failed', await state(lost), ['FAILED 1 waits PAID']);
  razorpay.blind(lost.pay, 1);
  await one.job.sweep(inMinutes(6));
  s.check('it cannot ask: it sends nothing', [await state(lost), keys(lost).length], [['FAILED 2 waits PAID'], 1]);
  await one.job.sweep(inMinutes(40));
  s.check('found, not sent again', [await state(lost), keys(lost).length, amounts(lost)], [['COMPLETED 3 ended REFUNDED'], 1, WHOLE]);

  s.section('the request never arrived');
  const dead = await paid();
  razorpay.plan(dead.pay, 'dead', '502');
  await cancelWith(one, dead);
  await one.job.sweep(inMinutes(6));
  await one.job.sweep(inMinutes(40));
  s.check('sent, once', [await state(dead), amounts(dead)], [['COMPLETED 3 ended REFUNDED'], WHOLE]);
  s.check('with the same key every time', new Set(keys(dead)).size, 1);

  s.section('the server stopped');
  const before = await paid();
  const stopped = apiProcess();
  stopped.source.send = async () => {};
  await cancelWith(stopped, before);
  await one.job.sweep(inMinutes(14));
  s.check('before the call: left alone for 15 minutes', await state(before), ['PENDING 0 waits PAID']);
  await one.job.sweep(inMinutes(16));
  s.check('then sent', [await state(before), amounts(before)], [['COMPLETED 1 ended REFUNDED'], WHOLE]);
  const after = await paid();
  await cancelWith(stopped, after);
  await one.gateway.refund(await one.tries.claim((await refundOf(after)).id, new Date(), true));
  s.check('after the call', [await state(after), amounts(after)], [['PENDING 1 waits PAID'], WHOLE]);
  await one.job.sweep(inMinutes(16));
  s.check('found, not sent again', [await state(after), amounts(after)], [['COMPLETED 2 ended REFUNDED'], WHOLE]);

  s.section('a refusal that is final');
  const full = await paid();
  razorpay.plan(full.pay, 'The payment has been fully refunded already.');
  await cancelWith(one, full);
  await one.job.sweep(inMinutes(9000));
  s.check('one try only', [await state(full), keys(full).length], [['FAILED 1 ended PAID'], 1]);
  s.check('told once, only who handles payments', [(await told(accounts, full)).map((n) => n.body), (await told(support, full)).length],
    [[`₹944.00 for ${full.code} was not sent back. The payment has been fully refunded already.`], 0]);
  const wallet = await paid();
  await db.payment.updateMany({ where: { bookingId: wallet.id }, data: { gatewayPaymentId: null } });
  await cancelWith(one, wallet);
  s.check('nothing was paid through the gateway', [await state(wallet), (await told(accounts, wallet)).length], [['FAILED 1 ended PAID'], 1]);

  s.section('the last try');
  const never = await paid();
  razorpay.plan(never.pay, ...Array(6).fill(NO_BALANCE), 'dead');
  await cancelWith(one, never);
  const waits = [];
  for (let at = 6; at < 20_000; at += 60) {
    const had = keys(never).length;
    await one.job.sweep(inMinutes(at));
    if (keys(never).length > had) waits.push(at);
  }
  s.check('7 tries, further and further apart', [keys(never).length, waits.length, waits.at(-1) > 4300], [7, 6, true]);
  s.check('then it stays failed', await state(never), ['FAILED 7 ended PAID']);
  const [news, ...more] = await told(accounts, never);
  s.check('told once, that it may have gone', [news?.body.includes('it may have gone out: check there before paying it by hand'), more.length], [true, 0]);

  s.section('refunded another way while it stood failed');
  const twice = await paid();
  razorpay.plan(twice.pay, NO_BALANCE);
  await cancelWith(one, twice);
  await db.bookingSession.update({ where: { id: twice.sessions[0].id }, data: { status: 'CONFIRMED' } });
  await cancelWith(one, twice, { mode: 'WALLET' });
  await one.job.sweep(inMinutes(6));
  s.check('dropped', [await state(twice), amounts(twice)], [['FAILED 2 ended REFUNDED', 'COMPLETED - ended REFUNDED'], []]);
  const unsure = await paid();
  razorpay.plan(unsure.pay, 'lost');
  await cancelWith(one, unsure);
  await db.bookingSession.update({ where: { id: unsure.sessions[0].id }, data: { status: 'CONFIRMED' } });
  s.check('one that may have gone is not refunded again', (await cancelWith(one, unsure, { mode: 'WALLET' })).refund.applied, false);

  s.section('one from before this was built');
  const old = await paid();
  await db.refund.create({ data: { bookingId: old.id, sessionId: old.sessions[0].id, amount: PAYABLE, mode: 'SOURCE', status: 'FAILED' } });
  await db.refund.create({ data: { bookingId: old.id, amount: PAYABLE, mode: 'SOURCE', status: 'PENDING' } });
  await one.job.sweep(inMinutes(90_000));
  s.check('never touched', [await state(old), razorpay.posts(old.pay).length], [['FAILED - ended PAID', 'PENDING - ended PAID'], 0]);

  s.section('a package, one refund for each session of one payment');
  const three = await paid({ packageId: pkg.id, weekdays: [1, 3, 5] });
  razorpay.plan(three.pay, NO_BALANCE, 'lost', 'pending');
  for (const n of [0, 1, 2]) await cancelWith(one, three, { n });
  s.check('one sent, two waiting', await state(three), ['FAILED 1 waits PAID', 'FAILED 1 waits PAID', 'PROCESSING 1 waits PAID']);
  await one.job.sweep(inMinutes(6));
  s.check('each once, all that was paid', [amounts(three).length, amounts(three).reduce((a, b) => a + b, 0)], [3, Number(three.payable) * 100]);
  s.check('the one on its way is not yet counted', await state(three), ['COMPLETED 2 ended PARTIALLY_REFUNDED', 'COMPLETED 2 ended PARTIALLY_REFUNDED', 'PROCESSING 1 waits PARTIALLY_REFUNDED']);

  s.section("the API's own job, within a minute");
  const real = await paid();
  await cancelWith(stopped, real);
  const waiting = await refundOf(real);
  await db.refundSend.update({ where: { refundId: waiting.id }, data: { nextTryAt: inMinutes(-1) } });
  for (let n = 0; n < 40 && (await refundOf(real)).status === 'PENDING'; n += 1) await new Promise((next) => { setTimeout(next, 2000); });
  s.check('sent by its development gateway', [await state(real), (await refundOf(real)).gatewayRefundId?.startsWith('rfnd_dev_')], [['COMPLETED 1 ended REFUNDED'], true]);
} finally {
  await remove();
}

s.done();
