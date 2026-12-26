import { Injectable, Logger } from '@nestjs/common';
import type {
  EmitInput,
  EmitTarget,
  PreparedNotification,
} from './emit-input';
import {
  ALL_EVENTS_SENTINEL,
  channelsFor,
  eventDefinition,
  isSuppressible,
  type NotificationEventKey,
} from './events';
import { InAppNotificationRepository } from './in-app-notification.repository';
import { NotificationCopyService } from './notification-copy.service';
import { NotificationPreferenceRepository } from './notification-preference.repository';
import { NotificationRecipientService } from './notification-recipient.service';
import { NotificationRepository } from './notification.repository';
import type { NotificationAudience } from '../../generated/prisma/enums';
import type { Prisma } from '../../generated/prisma/client';

/** Turns one event into its outbox and in-app rows. */
@Injectable()
export class NotificationEmitService {
  private readonly logger = new Logger('NotificationService');

  constructor(
    private readonly outbox: NotificationRepository,
    private readonly inApp: InAppNotificationRepository,
    private readonly preferences: NotificationPreferenceRepository,
    private readonly recipients: NotificationRecipientService,
    private readonly copy: NotificationCopyService,
  ) {}

  // `string & {}` keeps autocomplete for the known keys while still accepting
  // any string, without the union collapsing to `string`.
  async emit(
    eventKey: NotificationEventKey | (string & {}),
    input: EmitInput = {},
  ) {
    const { outbox, inApp } = await this.prepare(eventKey, input);
    // All of it or none: news half written would never be told again.
    if (outbox.length > 0 && inApp.length > 0) {
      await this.outbox.together((tx) => this.write({ outbox, inApp }, tx));
    } else {
      await this.write({ outbox, inApp });
    }

    this.logger.debug(
      `emit ${eventKey}: ${outbox.length} queued, ${inApp.length} in-app`,
    );
    return { queued: outbox.length, inApp: inApp.length };
  }

  /** With a `tx`, the news is written if and only if what it tells of is. */
  async write(
    { outbox, inApp }: PreparedNotification,
    tx?: Prisma.TransactionClient,
  ): Promise<void> {
    if (outbox.length > 0) await this.outbox.enqueue(outbox, tx);
    if (inApp.length > 0) await this.inApp.createInApp(inApp, tx);
  }

  /** Reads only, so that it can be done before a transaction opens. */
  async prepare(
    eventKey: NotificationEventKey | (string & {}),
    input: EmitInput = {},
  ): Promise<PreparedNotification> {
    const def = eventDefinition(eventKey);
    if (!def) {
      // A typo in an event key is a programming error, but it must not take a
      // booking down with it. Loud log, no throw.
      this.logger.error(`emit() called with unknown event key: ${eventKey}`);
      return { outbox: [], inApp: [] };
    }

    const outbox: Prisma.NotificationOutboxUncheckedCreateInput[] = [];
    const inApp: Prisma.InAppNotificationUncheckedCreateInput[] = [];

    const audiences: Array<[NotificationAudience, EmitTarget | undefined]> = [
      ['CUSTOMER', input.customer],
      ['INSTRUCTOR', input.instructor],
      ['ADMIN', input.admin ? {} : undefined],
    ];

    for (const [audience, target] of audiences) {
      if (!target) continue;

      const channels = channelsFor(eventKey, audience);
      if (channels.length === 0) continue;

      const recipients =
        audience === 'ADMIN'
          ? await this.recipients.resolveAdmins(
              typeof input.admin === 'object' ? input.admin : undefined,
            )
          : await this.recipients.resolveRecipients(target);

      for (const who of recipients) {
        const disabled =
          isSuppressible(eventKey) && who.userId
            ? await this.preferences.findDisabled(who.userId)
            : [];

        for (const channel of channels) {
          const suppressed = disabled.some(
            (d) =>
              d.channel === channel &&
              (d.eventKey === ALL_EVENTS_SENTINEL || d.eventKey === eventKey),
          );

          const copy = await this.copy.renderFor({
            eventKey,
            channel,
            audience,
            locale: who.language,
            data: input.data ?? {},
          });

          if (!copy) {
            this.logger.warn(
              `No template or default copy for ${eventKey}/${channel}/${audience}`,
            );
            continue;
          }

          const deepLink = input.deepLink ?? copy.deepLink;

          if (channel === 'IN_APP') {
            // In-app is not a delivery — the row *is* the notification, so it
            // is written directly and never queued. Suppression still applies.
            if (!suppressed) {
              inApp.push({
                userId: who.userId,
                adminUserId: who.adminUserId,
                eventKey,
                audience,
                title: copy.title ?? def.description,
                body: copy.body,
                deepLink,
                data: (input.data ?? {}) as Prisma.InputJsonValue,
              });
            }
            continue;
          }

          outbox.push({
            eventKey,
            channel,
            audience,
            userId: who.userId,
            adminUserId: who.adminUserId,
            templateId: copy.templateId,
            title: copy.title,
            body: copy.body,
            deepLink,
            data: (input.data ?? {}) as Prisma.InputJsonValue,
            destination:
              channel === 'SMS'
                ? who.mobile
                : channel === 'EMAIL'
                  ? who.email
                  : null,
            status: suppressed ? 'SUPPRESSED' : 'QUEUED',
            suppressedReason: suppressed
              ? 'Disabled by user preference'
              : null,
          });
        }
      }
    }

    return { outbox, inApp };
  }
}
