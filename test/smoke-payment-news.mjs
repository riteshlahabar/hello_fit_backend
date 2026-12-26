/**
 * A booking is made and a payment settled whether or not the news can be
 * written, and of a payment the customer is told as soon as it can be
 * (26-12-2026). A failed payment says what became of the slot.
 *
 * While "broken", a trigger refuses this suite's own customer any
 * notification. It names that one user, and goes with the suite.
 *
 *   npm run smoke:payment-news
 */
import { Logger } from '@nestjs/common';
import { DEFAULT_SETTINGS } from '../dist/modules/settings/settings.defaults.js';
import { lateWorld } from './late-payment-world.mjs';

// What cannot be written is logged with its stack.
Logger.overrideLogger(false);

const { s, db, w, stamp, made, ask, book, held, late, webhook, verify, left, told, remove } = await lateWorld();
const NAME = `smoke_no_news_${stamp}`;
const inMinutes = (minutes) => new Date(Date.now() + minutes * 60_000);
/** The customer's notifications page: what it lists of one booking. */
async function page({ code }, eventKey) {
  const list = await s.call('GET', '/app/notifications?limit=100', undefined, 200, 'customer');
  return list.data.filter((n) => n.eventKey === eventKey && n.body.includes(code)).map((n) => [n.title, n.deepLink]);
}
/** What a failed payment says, once per channel that says it, the page too. */
async function failedTexts({ code }) {
  const where = { eventKey: 'booking.payment_failed', userId: w.customerUserId, body: { contains: code } };
  const sent = await db.notificationOutbox.findMany({ where, orderBy: { channel: 'asc' } });
  const listed = await db.inAppNotification.findMany({ where });
  return [...sent.map((n) => [n.channel, n.body]), ...listed.map((n) => ['IN_APP', n.body])];
}
const onEach = (body) => ['PUSH', 'SMS', 'IN_APP'].map((channel) => [channel, body]);
const paidStatus = async (booking) => (await left(booking)).booking;

async function breakNews(table = 'notification_outbox') {
  await db.$executeRawUnsafe(`CREATE FUNCTION ${NAME}() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
    IF NEW.user_id = '${w.customerUserId}' THEN RAISE EXCEPTION 'no notifications today'; END IF; RETURN NEW; END $$`);
  await db.$executeRawUnsafe(`CREATE TRIGGER ${NAME} BEFORE INSERT ON ${table} FOR EACH ROW EXECUTE FUNCTION ${NAME}()`);
}
const mendNews = () => db.$executeRawUnsafe(`DROP FUNCTION IF EXISTS ${NAME}() CASCADE`);

/** The jobs, as one API process has them; the news over this suite's bookings only. */
async function job() {
  const load = async (path, name) => (await import(`../dist/modules/${path}.js`))[name];
  const make = async (path, name, ...args) => new (await load(path, name))(...args);
  const n = 'notification/';
  const emitter = await make(`${n}notification-emit.service`, 'NotificationEmitService',
    await make(`${n}notification.repository`, 'NotificationRepository', db),
    await make(`${n}in-app-notification.repository`, 'InAppNotificationRepository', db),
    await make(`${n}notification-preference.repository`, 'NotificationPreferenceRepository', db),
    await make(`${n}notification-recipient.service`, 'NotificationRecipientService', await make(`${n}notification-recipient.repository`, 'NotificationRecipientRepository', db)),
    await make(`${n}notification-copy.service`, 'NotificationCopyService', await make(`${n}notification-template.repository`, 'NotificationTemplateRepository', db)));
  const context = await make(`${n}notification-context.service`, 'NotificationContextService', db);
  const Untold = await load('payment/untold-payment.repository', 'UntoldPaymentRepository');
  class Own extends Untold {
    async find(...args) { return (await super.find(...args)).filter((row) => made.includes(row.bookingId)); }
  }
  const notifier = await make('booking/booking.notifications', 'BookingNotifications', emitter, context);
  const news = await make('payment/payment-news.service', 'PaymentNewsService', new Own(db), notifier, { get: (key) => DEFAULT_SETTINGS[key] });
  const holds = await make('booking/booking-expiry.service', 'BookingExpiryService', db, notifier);
  return { sweep: (now) => news.sweep(now), endHolds: () => holds.expireUnpaidBookings() };
}

try {
  const fine = await held(3);
  s.check('told at once', [await webhook(fine), await told(fine, 'booking.confirmed')], [201, 1]);
  const lateOne = await late(4);
  await db.bookingSession.updateMany({ where: { bookingId: lateOne.id }, data: { cancelReason: 'by hand' } });
  await db.booking.update({ where: { id: lateOne.id }, data: { cancelReason: 'by hand' } });

  s.section('on the notifications page');
  s.check('confirmed', await page(fine, 'booking.confirmed'), [['Booking confirmed', `/bookings/${fine.code}`]]);
  const both = await held(9);
  await Promise.all([webhook(both), verify(both), webhook(both, 'again')]);
  s.check('once, though webhook and verify both came', (await page(both, 'booking.confirmed')).length, 1);
  const refused = await held(10);
  const no = { bookingId: refused.id, gatewayOrderId: refused.orderId, gatewayPaymentId: `pay_bad_${stamp}`, signature: 'no', idempotencyKey: `bad-${stamp}` };
  for (const n of [1, 2]) s.check(`not verified, try ${n}`, (await ask('/app/customer/payments/verify', no)).status, 400);
  s.check('failed, once', await page(refused, 'booking.payment_failed'), [['Payment not completed', `/bookings/${refused.code}`]]);
  s.check('and the slot is still held', await failedTexts(refused), onEach(`We could not confirm booking ${refused.code}. The payment could not be verified. Your slot is still held, so you can try again.`));
  const { orderId } = (await ask('/app/customer/payments/order', { bookingId: refused.id })).data;
  s.check('it can be paid again', [(await verify({ ...refused, orderId })).status, await paidStatus(refused)], [201, 'PAID']);
  const unpaid = await held(12);
  await db.booking.update({ where: { id: unpaid.id }, data: { holdExpiresAt: inMinutes(-1) } });
  await (await job()).endHolds();
  s.check('the hold ended: released', await failedTexts(unpaid), onEach(`We could not confirm booking ${unpaid.code}. Payment was not completed within the hold window. Your slot has been released.`));

  s.section('the news cannot be written');
  const [hook, app] = [await held(5), await held(6)];
  const wallet = await book();
  const wrong = await held(7);
  await db.walletAccount.upsert({ where: { customerId: w.customerId }, create: { customerId: w.customerId, balance: 944 }, update: { balance: 944 } });
  await breakNews();
  const quiet = await book();
  s.check('a booking is made all the same, once', [await told(quiet, 'booking.created_payment_pending'), (await left(quiet)).sessions], [0, 'PENDING_PAYMENT']);
  s.check('the webhook is answered', [await webhook(hook), await paidStatus(hook)], [201, 'PAID']);
  s.check('the verify too', [(await verify(app)).status, await paidStatus(app)], [201, 'PAID']);
  s.check('and the wallet', [(await ask('/app/customer/payments/wallet', { bookingId: wallet.id })).status, await paidStatus(wallet)], [201, 'PAID']);
  s.check('one paid too late goes back', [await webhook(lateOne), (await left(lateOne)).refunds], [201, ['944 SOURCE COMPLETED PAID_AFTER_CANCEL']]);
  s.check('one that proves nothing is refused as ever', (await ask('/app/customer/payments/verify', { bookingId: wrong.id, gatewayOrderId: wrong.orderId, gatewayPaymentId: `pay_no_${stamp}`, signature: 'no' })).status, 400);

  s.section('told later');
  const news = async () => [await told(hook, 'booking.confirmed'), await told(app, 'booking.confirmed'), await told(wallet, 'booking.confirmed'), await told(lateOne, 'booking.payment_failed')];
  const [one, two] = [await job(), await job()];
  await one.sweep(inMinutes(6));
  s.check('not while it still cannot be', await news(), [0, 0, 0, 0]);
  await mendNews();
  await one.sweep(inMinutes(4));
  s.check('not before 5 minutes', await news(), [0, 0, 0, 0]);
  await Promise.all([one.sweep(inMinutes(6)), two.sweep(inMinutes(6))]);
  s.check('each once, by two processes', await news(), [1, 1, 1, 1]);
  await one.sweep(inMinutes(7));
  s.check('and on the page', [(await page(hook, 'booking.confirmed')).length, (await page(lateOne, 'booking.payment_failed')).length], [1, 1]);
  s.check('and never again', [await news(), await told(fine, 'booking.confirmed')], [[1, 1, 1, 1], 1]);
  const { body } = await db.notificationOutbox.findFirst({ where: { eventKey: 'booking.payment_failed', channel: 'PUSH', body: { contains: lateOne.code }, userId: w.customerUserId } });
  s.check('with the reason, and the slot', [body.includes('after this booking was cancelled'), body.endsWith('Your slot has been released.')], [true, true]);

  s.section('only half of it could be written');
  const half = await held(11);
  await breakNews('in_app_notifications');
  s.check('settled, and nothing written', [await webhook(half), await paidStatus(half), await told(half, 'booking.confirmed')], [201, 'PAID', 0]);
  await mendNews();
  await one.sweep(inMinutes(6));
  s.check('told later, all of it, once', [await told(half, 'booking.confirmed'), (await page(half, 'booking.confirmed')).length], [1, 1]);

  s.section('nothing to say');
  const off = await held(8);
  await webhook(off);
  await db.notificationOutbox.deleteMany({ where: { userId: w.customerUserId, body: { contains: off.code } } });
  await db.bookingSession.updateMany({ where: { bookingId: off.id }, data: { status: 'CANCELLED_BY_ADMIN' } });
  await one.sweep(inMinutes(6));
  s.check('a booking cancelled since', await told(off, 'booking.confirmed'), 0);
  await db.bookingSession.updateMany({ where: { bookingId: off.id }, data: { status: 'CONFIRMED' } });
  await one.sweep(inMinutes(60 * 25));
  s.check('a payment of the day before', await told(off, 'booking.confirmed'), 0);
} finally {
  await mendNews();
  await remove();
}

s.done();
