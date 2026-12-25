import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { minutesOfLocalDay, todayCalendar } from '../../common/dates/calendar';
import { formatClock } from '../../common/dates/clock';
import { formatDate } from '../../common/dates/format';
import type { Prisma } from '../../generated/prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { NotificationService } from '../notification/notification.service';
import { SettingsService } from '../settings/settings.service';
import {
  isReminderDue,
  minuteOf,
  moreOpenLabel,
} from './session-end-reminder.rule';

/** Started, not ended, and past the scheduled end. */
function pastEnd(now: Date): Prisma.BookingSessionWhereInput {
  const today = todayCalendar(now);

  return {
    status: 'IN_PROGRESS',
    deletedAt: null,
    OR: [
      { sessionDate: { lt: today } },
      { sessionDate: today, toMinute: { lte: minutesOfLocalDay(now) } },
    ],
  };
}

const OPEN_SESSION = {
  id: true,
  sessionDate: true,
  fromMinute: true,
  toMinute: true,
  service: { select: { name: true } },
  endReminder: { select: { instructorId: true, sentAt: true } },
} satisfies Prisma.BookingSessionSelect;

/**
 * Pushes a trainer about the sessions they started and have not ended (client,
 * 24-12-2026): when the end passes, then every `scheduling.endReminderEveryMin`
 * minutes until the End OTP is entered. One push per trainer, however many
 * sessions are open.
 *
 * The push is claimed in the database before it is queued, so a restart or a
 * second API process never sends the same one again. A push lost between the
 * two is not repeated either; the next one is due half an hour later.
 */
@Injectable()
export class SessionEndReminderService {
  private readonly logger = new Logger(SessionEndReminderService.name);
  private running = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly settings: SettingsService,
    private readonly notifications: NotificationService,
  ) {}

  @Cron(CronExpression.EVERY_MINUTE)
  async run(): Promise<void> {
    if (this.running) return;
    this.running = true;

    try {
      const now = new Date();
      const trainers = await this.prisma.bookingSession.findMany({
        where: {
          ...pastEnd(now),
          // Anyone else cannot open the app's bookings, so cannot end one.
          instructor: {
            status: 'ACTIVE',
            onboardingStage: 'APPROVED',
            deletedAt: null,
          },
        },
        distinct: ['instructorId'],
        select: { instructorId: true },
      });

      for (const { instructorId } of trainers) {
        if (instructorId) await this.remind(instructorId, now);
      }
    } catch (error) {
      this.logger.error(
        'End reminder sweep failed',
        error instanceof Error ? error.stack : String(error),
      );
    } finally {
      this.running = false;
    }
  }

  /** One trainer. A failure here must not stop the others. */
  private async remind(instructorId: string, now: Date): Promise<void> {
    try {
      const open = await this.claim(instructorId, now);
      if (open.length === 0) return;

      const [oldest] = open;
      await this.notifications.emit('session.end_overdue', {
        instructor: { instructorId },
        data: {
          sessionId: oldest.id,
          serviceName: oldest.service.name,
          sessionDate: formatDate(oldest.sessionDate),
          fromTime: formatClock(oldest.fromMinute),
          toTime: formatClock(oldest.toMinute),
          moreOpen: moreOpenLabel(open.length - 1),
          // Read again just before the send: see `end-reminder.gate.ts`.
          sessionIds: open.map((session) => session.id),
        },
      });
    } catch (error) {
      this.logger.error(
        `End reminder failed for trainer ${instructorId}`,
        error instanceof Error ? error.stack : String(error),
      );
    }
  }

  /**
   * The trainer's open sessions, oldest first, if a push is due now and nobody
   * else has taken it; else none. The trainer's row is locked, so two
   * processes take turns and the second one reads what the first one wrote.
   */
  private claim(instructorId: string, now: Date) {
    const { endReminderEveryMin } = this.settings.get('scheduling');

    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM instructor_profiles WHERE id = ${instructorId}::uuid FOR NO KEY UPDATE`;

      const open = await tx.bookingSession.findMany({
        where: { ...pastEnd(now), instructorId },
        orderBy: [{ sessionDate: 'asc' }, { fromMinute: 'asc' }],
        select: OPEN_SESSION,
      });

      const lastSent = open.map(({ endReminder }) =>
        // One sent to a trainer who had the session before does not count.
        endReminder?.instructorId === instructorId ? endReminder.sentAt : null,
      );
      if (!isReminderDue(lastSent, now, endReminderEveryMin)) return [];

      const sessionIds = open.map((session) => session.id);
      await tx.sessionEndReminder.deleteMany({
        where: { sessionId: { in: sessionIds } },
      });
      await tx.sessionEndReminder.createMany({
        data: sessionIds.map((sessionId) => ({
          sessionId,
          instructorId,
          sentAt: minuteOf(now),
        })),
      });

      return open;
    });
  }
}
