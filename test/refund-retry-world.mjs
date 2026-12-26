/**
 * For the `smoke-refund-retry*` suites: paid bookings from the API, and the
 * refund classes from `dist` wired to a fake Razorpay, as many "API processes"
 * as a suite wants. Time is given to `sweep`, so nothing waits for a pause and
 * the job of the API under test, on the real clock, never sees these rows due.
 */
import { Logger } from '@nestjs/common';
import { DEFAULT_SETTINGS } from '../dist/modules/settings/settings.defaults.js';
import { InAppNotificationRepository } from '../dist/modules/notification/in-app-notification.repository.js';
import { NotificationCopyService } from '../dist/modules/notification/notification-copy.service.js';
import { NotificationEmitService } from '../dist/modules/notification/notification-emit.service.js';
import { NotificationPreferenceRepository } from '../dist/modules/notification/notification-preference.repository.js';
import { NotificationRecipientRepository } from '../dist/modules/notification/notification-recipient.repository.js';
import { NotificationRecipientService } from '../dist/modules/notification/notification-recipient.service.js';
import { NotificationTemplateRepository } from '../dist/modules/notification/notification-template.repository.js';
import { NotificationRepository } from '../dist/modules/notification/notification.repository.js';
import { RazorpayClient } from '../dist/modules/payment/gateway/razorpay.client.js';
import { RazorpayGateway } from '../dist/modules/payment/gateway/razorpay.gateway.js';
import { PendingRefundService } from '../dist/modules/payment/pending-refund.service.js';
import { RefundOutcomeService } from '../dist/modules/payment/refund-outcome.service.js';
import { RefundRetryService } from '../dist/modules/payment/refund-retry.service.js';
import { RefundService } from '../dist/modules/payment/refund.service.js';
import { RefundTriesService } from '../dist/modules/payment/refund-tries.service.js';
import { SessionCanceller } from '../dist/modules/payment/session-canceller.js';
import { SourceRefundService } from '../dist/modules/payment/source-refund.service.js';
import { WalletService } from '../dist/modules/wallet/wallet.service.js';
import { fakeRazorpay } from './fake-razorpay.mjs';
import { securityWorld } from './security-world.mjs';

// Every failed try is logged with its stack, and most tries here fail.
Logger.overrideLogger(false);

const settings = { get: (key) => DEFAULT_SETTINGS[key] };
const config = { get: (key) => ({ RAZORPAY_KEY_ID: 'rzp_test_fake', RAZORPAY_KEY_SECRET: 'fake-secret' })[key] };

export async function refundWorld() {
  const world = await securityWorld();
  const { s, db, w, made, book, settle } = world;
  const razorpay = fakeRazorpay();
  const uninstall = razorpay.install();
  const admins = [];
  let refundIds = [];

  /** Only this suite's rows: the fake must not "send" anybody else's. */
  const own = async (ids) =>
    (await db.refund.findMany({ where: { id: { in: ids }, bookingId: { in: made } }, select: { id: true } })).map((r) => r.id);
  class OwnTries extends RefundTriesService {
    async due(now) {
      return own(await super.due(now, 1000));
    }
  }
  class OwnPending extends PendingRefundService {
    async due(now) {
      return own(await super.due(now, 1000));
    }
  }

  function apiProcess() {
    const emitter = new NotificationEmitService(
      new NotificationRepository(db),
      new InAppNotificationRepository(db),
      new NotificationPreferenceRepository(db),
      new NotificationRecipientService(new NotificationRecipientRepository(db)),
      new NotificationCopyService(new NotificationTemplateRepository(db)),
    );
    const tries = new OwnTries(db, settings);
    const gateway = new RazorpayGateway(config, new RazorpayClient(config));
    const outcomes = new RefundOutcomeService(db, emitter);
    const source = new SourceRefundService(tries, outcomes, settings, gateway);
    const pending = new OwnPending(db, settings, outcomes, gateway);
    const canceller = new SessionCanceller(new WalletService(db), tries);
    return { tries, gateway, source, job: new RefundRetryService(tries, source, pending), refunds: new RefundService(db, settings, canceller, source) };
  }

  async function paid(extra) {
    const booking = await book(extra);
    await settle(booking.id);
    const payment = await db.payment.findFirst({ where: { bookingId: booking.id, status: 'CAPTURED' } });
    return { ...booking, pay: payment.gatewayPaymentId };
  }

  const cancelWith = (process, booking, { mode = 'SOURCE', n = 0 } = {}) => process.refunds.cancelSession({
    sessionId: booking.sessions[n].id, cancelledBy: 'CUSTOMER', actorId: w.customerUserId, actorType: 'CUSTOMER', reason: 'retry smoke', mode,
  });

  /** The refund, its send and its booking, in one comparable line. */
  async function state(booking) {
    const row = await db.booking.findUnique({ where: { id: booking.id }, include: { refunds: { include: { send: true }, orderBy: { createdAt: 'asc' } } } });
    return row.refunds.map((r) => `${r.status} ${r.send?.tries ?? '-'} ${r.send?.nextTryAt ? 'waits' : 'ended'} ${row.paymentStatus}`);
  }
  const refundOf = (booking) => db.refund.findFirst({ where: { bookingId: booking.id }, include: { send: true }, orderBy: { createdAt: 'asc' } });

  /** An admin with a seeded role, to see who is told. */
  async function admin(slug) {
    const role = await db.role.findFirstOrThrow({ where: { slug } });
    const row = await db.adminUser.create({ data: { email: `retry-${slug}-${Date.now()}@hellofit.test`, name: slug, passwordHash: 'none', roleId: role.id } });
    admins.push(row.id);
    return row.id;
  }
  const told = (adminUserId, { code }) => db.inAppNotification.findMany({ where: { adminUserId, eventKey: 'refund.failed', body: { contains: code } } });

  async function remove() {
    await world.remove(async () => {
      uninstall();
      const codes = (await db.booking.findMany({ where: { id: { in: made } }, select: { code: true } })).map((b) => b.code);
      await db.inAppNotification.deleteMany({ where: { eventKey: 'refund.failed', createdAt: { gte: w.startedAt }, OR: codes.map((code) => ({ body: { contains: code } })) } });
      await db.adminUser.deleteMany({ where: { id: { in: admins } } });
      refundIds = (await db.refund.findMany({ where: { bookingId: { in: made } }, select: { id: true } })).map((r) => r.id);
    });
    const left = await s.cleanup((fresh) => fresh.refundSend.count({ where: { refundId: { in: refundIds } } }));
    s.check('its sends went with each refund', [refundIds.length > 0, left], [true, 0]);
  }

  return { ...world, razorpay, apiProcess, paid, cancelWith, state, refundOf, admin, told, remove };
}

export const inMinutes = (minutes) => new Date(Date.now() + minutes * 60_000);
