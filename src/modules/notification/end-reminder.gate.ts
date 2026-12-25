import { Injectable } from '@nestjs/common';
import type { Prisma } from '../../generated/prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { SettingsService } from '../settings/settings.service';

const EVENT = 'session.end_overdue';

interface QueuedRow {
  eventKey: string;
  userId: string | null;
  data: Prisma.JsonValue;
  attempts: number;
  lastError: string | null;
  createdAt: Date;
}

/**
 * The last look before an end reminder is sent. It can wait in the outbox for
 * a minute, or for longer after a failed send, and by then the trainer may
 * have ended the session. Every other event passes straight through.
 */
@Injectable()
export class EndReminderGate {
  constructor(
    private readonly prisma: PrismaService,
    private readonly settings: SettingsService,
  ) {}

  /** Why the row must not be sent any more, or null when it may be. */
  async refusal(row: QueuedRow, now: Date = new Date()): Promise<string | null> {
    if (row.eventKey !== EVENT) return null;

    // Taken for sending before and neither sent nor failed: the server
    // stopped halfway, and the push may well have gone out.
    if (row.attempts > 0 && row.lastError === null) {
      return 'An earlier try may already have been delivered';
    }

    const { endReminderEveryMin } = this.settings.get('scheduling');
    const ageMs = now.getTime() - row.createdAt.getTime();
    if (ageMs >= endReminderEveryMin * 60_000) {
      return 'The next reminder has taken its place';
    }

    const ids = sessionIdsOf(row.data);
    const open =
      row.userId === null
        ? 0
        : await this.prisma.bookingSession.count({
            where: {
              id: { in: ids },
              status: 'IN_PROGRESS',
              deletedAt: null,
              instructor: { userId: row.userId },
            },
          });

    return ids.length > 0 && open === ids.length
      ? null
      : 'A session it names is no longer open';
  }
}

function sessionIdsOf(data: Prisma.JsonValue): string[] {
  const ids = (data as { sessionIds?: unknown } | null)?.sessionIds;
  return Array.isArray(ids)
    ? ids.filter((id): id is string => typeof id === 'string')
    : [];
}
