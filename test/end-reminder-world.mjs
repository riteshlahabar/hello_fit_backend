/**
 * Two trainer-app worlds for `smoke-session-end-reminder.mjs`, with sessions
 * left open past their end, and the reminder's own classes from `dist` wired
 * to a push sender that only writes down what it is given.
 */
import { createWorld, removeWorld } from './trainer-app-fixture.mjs';
import { DeliveryFailureService } from '../dist/modules/notification/delivery-failure.service.js';
import { InAppNotificationRepository } from '../dist/modules/notification/in-app-notification.repository.js';
import { NotificationCopyService } from '../dist/modules/notification/notification-copy.service.js';
import { NotificationDeliveryService } from '../dist/modules/notification/notification-delivery.service.js';
import { NotificationDispatchService } from '../dist/modules/notification/notification-dispatch.service.js';
import { NotificationEmitService } from '../dist/modules/notification/notification-emit.service.js';
import { NotificationPreferenceRepository } from '../dist/modules/notification/notification-preference.repository.js';
import { NotificationRecipientRepository } from '../dist/modules/notification/notification-recipient.repository.js';
import { NotificationRecipientService } from '../dist/modules/notification/notification-recipient.service.js';
import { NotificationTemplateRepository } from '../dist/modules/notification/notification-template.repository.js';
import { PushDeliveryService } from '../dist/modules/notification/push-delivery.service.js';
import { NotificationRepository } from '../dist/modules/notification/notification.repository.js';
import { NotificationService } from '../dist/modules/notification/notification.service.js';
import { EndReminderGate } from '../dist/modules/notification/end-reminder.gate.js';
import { SessionEndReminderService } from '../dist/modules/session/session-end-reminder.service.js';
import { SessionNoShowService } from '../dist/modules/session/session-no-show.service.js';
import { minutesOfLocalDay, todayCalendar } from '../dist/common/dates/calendar.js';
import { DEFAULT_SETTINGS } from '../dist/modules/settings/settings.defaults.js';

export const START = '1234';
export const END = '5678';
const DAY = 86_400_000;

/** `end` is minutes from now; `day` is whole days from today. */
const SESSIONS = {
  yesterday: { status: 'IN_PROGRESS', day: -1, from: 450, to: 510 },
  justOver: { status: 'IN_PROGRESS', end: 0 },
  running: { status: 'IN_PROGRESS', end: 40 },
  missed: { status: 'ASSIGNED', day: -1, from: 600, to: 660 },
  next: { status: 'ASSIGNED', end: 90 },
};

async function addSessions(db, made, wanted) {
  const base = await db.bookingSession.findUnique({ where: { id: made.sessionIds[2] } });
  const now = new Date();
  const ids = {};
  let sequence = 40;

  for (const name of wanted) {
    const { status, day = 0, end, from, to } = SESSIONS[name];
    const toMinute = to ?? minutesOfLocalDay(now) + end;
    sequence += 1;
    const row = await db.bookingSession.create({
      data: {
        bookingId: made.bookingId,
        sequence,
        serviceId: base.serviceId,
        sessionDate: new Date(todayCalendar(now).getTime() + day * DAY),
        fromMinute: from ?? toMinute - 60,
        toMinute,
        durationMin: 60,
        addressId: base.addressId,
        instructorId: made.trainerId,
        status,
        sessionValue: 800,
        checkInOtp: START,
        checkOutOtp: END,
      },
    });
    ids[name] = row.id;
    if (status === 'IN_PROGRESS') {
      await db.checkIn.create({
        data: { sessionId: row.id, instructorId: made.trainerId, checkInAt: now, geoVerified: false, otpUsed: true },
      });
    }
  }
  return ids;
}

export async function createReminderWorld(db, stamp) {
  const mine = await createWorld(db, stamp, `9${stamp}`);
  const theirs = await createWorld(db, `${stamp.slice(1)}7`, `8${stamp}`);
  for (const made of [mine, theirs]) {
    await db.device.create({
      data: { userId: made.trainerUserId, platform: 'ANDROID', deviceId: `eo-${made.trainerId}`, fcmToken: `fake-${made.trainerId}` },
    });
  }
  return {
    mine,
    theirs,
    s: await addSessions(db, mine, Object.keys(SESSIONS)),
    their: (await addSessions(db, theirs, ['justOver'])).justOver,
  };
}

export async function removeReminderWorld(db, world) {
  for (const made of [world.mine, world.theirs]) {
    const userId = made.trainerUserId;
    await db.notificationOutbox.deleteMany({ where: { userId } });
    await db.inAppNotification.deleteMany({ where: { userId } });
    await db.device.deleteMany({ where: { userId } });
    await removeWorld(db, made);
  }
}

/** One API process: its crons, and the pushes it would have sent. */
export function apiProcess(db, world, pushes, answer = () => ({ ok: true })) {
  const settings = { get: (key) => DEFAULT_SETTINGS[key] };
  const users = [world.mine.trainerUserId, world.theirs.trainerUserId];

  // Only this suite's rows: the fake must not swallow anybody else's.
  class OwnRows extends NotificationRepository {
    findDue(limit, now) {
      return super.findDue(limit, now).then((rows) => rows.filter((row) => users.includes(row.userId)));
    }
  }
  const repo = new OwnRows(db);
  const push = {
    name: 'fake',
    sendToTokens: async (tokens, message) => {
      pushes.push({ tokens, ...message });
      return tokens.map(answer);
    },
  };
  const emitter = new NotificationEmitService(
    repo,
    new InAppNotificationRepository(db),
    new NotificationPreferenceRepository(db),
    new NotificationRecipientService(new NotificationRecipientRepository(db)),
    new NotificationCopyService(new NotificationTemplateRepository(db)),
  );
  const failures = new DeliveryFailureService(repo);
  const pushDelivery = new PushDeliveryService(repo, push, failures);
  const delivery = new NotificationDeliveryService(repo, pushDelivery, {}, {}, failures);
  return {
    noShows: new SessionNoShowService(db, settings),
    reminders: new SessionEndReminderService(db, settings, new NotificationService(emitter)),
    dispatch: new NotificationDispatchService(repo, delivery, failures, new EndReminderGate(db, settings)),
  };
}

/** The API under test runs the same crons at :00, so keep clear of it. */
export async function clearOfTheMinute() {
  const second = new Date().getSeconds();
  if (second > 40 || second < 3) {
    await new Promise((r) => setTimeout(r, ((63 - second) % 60) * 1000));
  }
}
