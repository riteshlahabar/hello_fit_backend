import { Injectable } from '@nestjs/common';
import type { EmitInput, PreparedNotification } from './emit-input';
import type { NotificationEventKey } from './events';
import { InAppNotificationService } from './in-app-notification.service';
import { NotificationEmitService } from './notification-emit.service';
import { NotificationPreferenceService } from './notification-preference.service';
import type { Prisma } from '../../generated/prisma/client';
import type { NotificationChannel } from '../../generated/prisma/enums';

export type { EmitInput, EmitTarget } from './emit-input';

/**
 * The one entry point domain code uses: `notifications.emit(key, input)`.
 *
 * **Emit never throws and never blocks the caller's transaction.** A booking
 * must not fail because FCM is down, so `emit` only writes outbox rows — the
 * dispatch cron does the sending. That is the same Postgres-deadline pattern
 * every other timed behaviour here uses in place of BullMQ: it survives a
 * restart, and the admin outbox screen shows exactly what was sent and what
 * failed.
 *
 * Copy is rendered **at enqueue time**, not at send time: what a customer
 * received must not change because ops edited the template five minutes later.
 */
@Injectable()
export class NotificationService {
  constructor(
    private readonly emitter: NotificationEmitService,
    private readonly inApp: InAppNotificationService,
    private readonly preferences: NotificationPreferenceService,
  ) {}

  emit(
    eventKey: NotificationEventKey | (string & {}),
    input: EmitInput = {},
  ) {
    return this.emitter.emit(eventKey, input);
  }

  /**
   * For news that must not be lost: `prepare` it before the transaction, then
   * `write` it inside, with the change it tells of.
   */
  prepare(eventKey: NotificationEventKey, input: EmitInput) {
    return this.emitter.prepare(eventKey, input);
  }

  write(prepared: PreparedNotification, tx: Prisma.TransactionClient) {
    return this.emitter.write(prepared, tx);
  }

  listInApp(userId: string, unreadOnly: boolean, page: number, limit: number) {
    return this.inApp.listInApp(userId, unreadOnly, page, limit);
  }

  markRead(userId: string, id: string) {
    return this.inApp.markRead(userId, id);
  }

  markAllRead(userId: string) {
    return this.inApp.markAllRead(userId);
  }

  listInAppForAdmin(
    adminUserId: string,
    unreadOnly: boolean,
    page: number,
    limit: number,
  ) {
    return this.inApp.listInAppForAdmin(adminUserId, unreadOnly, page, limit);
  }

  markReadForAdmin(adminUserId: string, id: string) {
    return this.inApp.markReadForAdmin(adminUserId, id);
  }

  getPreferences(userId: string) {
    return this.preferences.getPreferences(userId);
  }

  setPreference(
    userId: string,
    channel: NotificationChannel,
    eventKey: string | null,
    enabled: boolean,
  ) {
    return this.preferences.setPreference(userId, channel, eventKey, enabled);
  }
}
