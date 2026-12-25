import { Inject, Injectable } from '@nestjs/common';
import {
  EMAIL_SENDER,
  SMS_SENDER,
  type EmailSender,
  type SendOutcome,
  type SmsSender,
} from './channels/channel.port';
import { DeliveryFailureService } from './delivery-failure.service';
import { NotificationRepository } from './notification.repository';
import { PushDeliveryService } from './push-delivery.service';

/** Sends one outbox row on its channel. */
@Injectable()
export class NotificationDeliveryService {
  constructor(
    private readonly repo: NotificationRepository,
    private readonly pushes: PushDeliveryService,
    @Inject(SMS_SENDER) private readonly sms: SmsSender,
    @Inject(EMAIL_SENDER) private readonly email: EmailSender,
    private readonly failures: DeliveryFailureService,
  ) {}

  async deliver(
    row: Awaited<ReturnType<NotificationRepository['findDue']>>[number],
  ): Promise<boolean> {
    switch (row.channel) {
      case 'PUSH':
        return this.pushes.deliverPush(row);
      case 'SMS':
        return this.deliverSimple(
          row.id,
          row.attempts,
          row.destination,
          () => this.sms.send(row.destination!, row.body),
          'no mobile number on the account',
        );
      case 'EMAIL':
        return this.deliverSimple(
          row.id,
          row.attempts,
          row.destination,
          () =>
            this.email.send(row.destination!, {
              subject: row.title ?? 'HelloFit',
              body: row.body,
            }),
          'no email address on the account',
        );
      case 'IN_APP':
        // In-app rows are written directly by `emit` and never queued. One
        // here means a bug upstream, so it is closed out rather than retried.
        await this.repo.markOutbox(row.id, {
          status: 'SUPPRESSED',
          suppressedReason: 'IN_APP is written directly, not dispatched',
        });
        return true;
      default:
        await this.repo.markOutbox(row.id, {
          status: 'FAILED',
          lastError: `Unknown channel ${String(row.channel)}`,
        });
        return false;
    }
  }

  /** SMS and email: one destination, one outcome. */
  private async deliverSimple(
    id: string,
    attempts: number,
    destination: string | null,
    send: () => Promise<SendOutcome>,
    missingDestinationReason: string,
  ): Promise<boolean> {
    if (!destination) {
      await this.repo.markOutbox(id, {
        status: 'SUPPRESSED',
        suppressedReason: missingDestinationReason,
      });
      return true;
    }

    const outcome = await send();

    if (outcome.ok) {
      await this.repo.markOutbox(id, {
        status: 'SENT',
        attempts: attempts + 1,
        sentAt: new Date(),
        providerMessageId: outcome.messageId ?? null,
        lastError: null,
      });
      return true;
    }

    if (outcome.permanentFailure) {
      await this.repo.markOutbox(id, {
        status: 'FAILED',
        attempts: attempts + 1,
        lastError: outcome.error?.slice(0, 1000) ?? 'permanent failure',
      });
      return false;
    }

    await this.failures.recordFailure(id, attempts, outcome.error ?? 'unknown error');
    return false;
  }
}
