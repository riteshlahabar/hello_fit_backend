import { Injectable } from '@nestjs/common';
import { NotificationRepository } from './notification.repository';
import { nextAttemptAt, shouldRetry } from './retry';

/** What happens to an outbox row whose send failed. */
@Injectable()
export class DeliveryFailureService {
  constructor(private readonly repo: NotificationRepository) {}

  /**
   * Schedules a retry, or gives up once the cap is reached. A failed row stays
   * visible in the admin outbox with its last error rather than disappearing.
   */
  async recordFailure(
    id: string,
    attempts: number,
    error: string,
  ): Promise<void> {
    const next = attempts + 1;

    if (shouldRetry(next)) {
      await this.repo.markOutbox(id, {
        status: 'QUEUED',
        attempts: next,
        nextAttemptAt: nextAttemptAt(next),
        lastError: error.slice(0, 1000),
      });
      return;
    }

    await this.repo.markOutbox(id, {
      status: 'FAILED',
      attempts: next,
      lastError: error.slice(0, 1000),
    });
  }
}
