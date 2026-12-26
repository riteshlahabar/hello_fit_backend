import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { RefundTriesService } from './refund-tries.service';
import { SourceRefundService } from './source-refund.service';

/**
 * Sends the gateway refunds that failed or were interrupted again (client,
 * 26-12-2026), at the pauses in the `refundRetry` setting.
 *
 * It sees only refunds with a `refund_sends` row, so none from before that
 * table. Each try is claimed in the database, so a second API process never
 * sends the same one.
 */
@Injectable()
export class RefundRetryService {
  private readonly logger = new Logger(RefundRetryService.name);

  /** Per-tick cap. What is left is due again a minute later. */
  private static readonly BATCH = 50;

  private running = false;

  constructor(
    private readonly tries: RefundTriesService,
    private readonly source: SourceRefundService,
  ) {}

  @Cron(CronExpression.EVERY_MINUTE)
  async run(): Promise<void> {
    if (this.running) return;
    this.running = true;

    try {
      await this.sweep(new Date());
    } catch (error) {
      this.logger.error(
        'Refund retry sweep failed',
        error instanceof Error ? error.stack : String(error),
      );
    } finally {
      this.running = false;
    }
  }

  /** `at`: the time to take it for. It runs on during a slow sweep. */
  async sweep(at: Date): Promise<void> {
    const ahead = at.getTime() - Date.now();

    for (const id of await this.tries.due(at, RefundRetryService.BATCH)) {
      try {
        await this.source.retry(id, new Date(Date.now() + ahead));
      } catch (error) {
        // One refund must not stop the others; this one counts as interrupted.
        this.logger.error(
          `Refund ${id} could not be tried again`,
          error instanceof Error ? error.stack : String(error),
        );
      }
    }
  }
}
