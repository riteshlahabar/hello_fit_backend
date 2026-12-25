import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { DeliveryFailureService } from './delivery-failure.service';
import { EndReminderGate } from './end-reminder.gate';
import { NotificationDeliveryService } from './notification-delivery.service';
import { NotificationRepository } from './notification.repository';
import { CLAIM_LEASE_MS } from './retry';

/**
 * Delivers queued outbox rows.
 *
 * Every minute, because a session reminder or an offer countdown is only useful
 * promptly — this is the one cron here where the interval is about user-visible
 * latency rather than housekeeping. Sub-minute precision is what BullMQ would
 * buy, and the offer timer is 10 minutes, so a minute is comfortably enough.
 *
 * A row is claimed in the database before the send (`claimOutbox`), so neither
 * a slow provider nor a second API process sends the same notification twice.
 */
@Injectable()
export class NotificationDispatchService {
  private readonly logger = new Logger(NotificationDispatchService.name);

  /** Per-tick cap. Keeps one backlog from monopolising the process. */
  private static readonly BATCH = 100;

  private running = false;

  constructor(
    private readonly repo: NotificationRepository,
    private readonly delivery: NotificationDeliveryService,
    private readonly failures: DeliveryFailureService,
    private readonly endReminders: EndReminderGate,
  ) {}

  @Cron(CronExpression.EVERY_MINUTE)
  async run(): Promise<void> {
    if (this.running) {
      this.logger.warn('Previous dispatch is still running; skipping this tick');
      return;
    }
    this.running = true;

    try {
      const due = await this.repo.findDue(
        NotificationDispatchService.BATCH,
        new Date(),
      );
      if (due.length === 0) return;

      let sent = 0;
      let failed = 0;

      for (const row of due) {
        try {
          const refusal = await this.endReminders.refusal(row);
          const lease = new Date(Date.now() + CLAIM_LEASE_MS);
          if (!(await this.repo.claimOutbox(row, lease))) continue;

          if (refusal) {
            await this.repo.markOutbox(row.id, {
              status: 'SUPPRESSED',
              suppressedReason: refusal,
            });
            continue;
          }

          const ok = await this.delivery.deliver(row);
          if (ok) sent += 1;
          else failed += 1;
        } catch (error) {
          failed += 1;
          // One poisoned row must not stop the batch.
          await this.failures.recordFailure(
            row.id,
            row.attempts,
            error instanceof Error ? error.message : String(error),
          );
        }
      }

      this.logger.log(
        `Dispatched ${due.length} notification(s): ${sent} sent, ${failed} failed`,
      );
    } catch (error) {
      this.logger.error(
        'Notification dispatch failed',
        error instanceof Error ? error.stack : String(error),
      );
    } finally {
      this.running = false;
    }
  }
}
