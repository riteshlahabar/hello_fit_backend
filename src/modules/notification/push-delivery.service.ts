import { Inject, Injectable } from '@nestjs/common';
import { PUSH_SENDER, type PushSender } from './channels/channel.port';
import { DeliveryFailureService } from './delivery-failure.service';
import { pushPriority } from './events';
import { NotificationRepository } from './notification.repository';

/** Sends one outbox row as a push. */
@Injectable()
export class PushDeliveryService {
  constructor(
    private readonly repo: NotificationRepository,
    @Inject(PUSH_SENDER) private readonly push: PushSender,
    private readonly failures: DeliveryFailureService,
  ) {}

  /**
   * Push fans out to every live device. Partial success counts as sent — a
   * customer with a dead tablet token and a live phone got the message — and
   * each permanently dead token is cleared so it is never tried again.
   */
  async deliverPush(
    row: Awaited<ReturnType<NotificationRepository['findDue']>>[number],
  ): Promise<boolean> {
    // An admin recipient has no `User` row and therefore no devices at all:
    // the spec's admin "push" means web push from the admin panel, which needs
    // its own device registration and does not exist yet. Suppressed with a
    // reason that says so, rather than retried four times against nothing.
    if (row.adminUserId) {
      await this.repo.markOutbox(row.id, {
        status: 'SUPPRESSED',
        suppressedReason:
          'Admin web push is not implemented — the in-app row carries this event',
      });
      return true;
    }

    const devices = (row.user?.devices ?? []).filter((d) => d.fcmToken);

    if (devices.length === 0) {
      // Not a failure worth retrying: there is no device to send to until the
      // app registers one, and by then this notification is stale.
      await this.repo.markOutbox(row.id, {
        status: 'SUPPRESSED',
        suppressedReason: 'No registered device token',
      });
      return true;
    }

    const attempts = row.attempts + 1;
    const outcomes = await this.push.sendToTokens(
      devices.map((d) => d.fcmToken!),
      {
        title: row.title ?? 'HelloFit',
        body: row.body,
        deepLink: row.deepLink ?? undefined,
        priority: pushPriority(row.eventKey),
        data: { eventKey: row.eventKey },
      },
    );

    // Prune dead tokens regardless of the overall result.
    const dead = outcomes
      .map((outcome, index) => (outcome.permanentFailure ? devices[index] : null))
      .filter((device): device is (typeof devices)[number] => device !== null);

    await Promise.all(
      dead.map((device) =>
        this.repo.clearFcmToken(device.id).catch(() => undefined),
      ),
    );

    const delivered = outcomes.filter((o) => o.ok);
    if (delivered.length > 0) {
      await this.repo.markOutbox(row.id, {
        status: 'SENT',
        attempts,
        sentAt: new Date(),
        providerMessageId: delivered[0].messageId ?? null,
        lastError: null,
      });
      return true;
    }

    // Every token failed. If they all failed *permanently*, there is nothing
    // left to retry against — retrying would just re-send to nothing.
    const allPermanent = outcomes.every((o) => o.permanentFailure);
    const error = outcomes.map((o) => o.error).filter(Boolean).join('; ');

    if (allPermanent) {
      await this.repo.markOutbox(row.id, {
        status: 'FAILED',
        attempts,
        lastError: `every device token is dead: ${error}`.slice(0, 1000),
      });
      return false;
    }

    await this.failures.recordFailure(row.id, row.attempts, error);
    return false;
  }
}
