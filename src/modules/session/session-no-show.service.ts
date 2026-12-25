import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { PrismaService } from '../../prisma/prisma.service';
import { SettingsService } from '../settings/settings.service';
import {
  minutesOfLocalDay,
  todayCalendar,
} from '../../common/dates/calendar';

/**
 * Marks teacher no-shows where check-in never happened.
 *
 * It never touches a session that was started: only the customer's End OTP
 * closes one (client, 24-12-2026, in place of spec 3.4's auto-complete). The
 * trainer is reminded instead — see `session-end-reminder.service.ts`.
 */
@Injectable()
export class SessionNoShowService {
  private readonly logger = new Logger(SessionNoShowService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly settings: SettingsService,
  ) {}

  @Cron(CronExpression.EVERY_10_MINUTES)
  async run(): Promise<void> {
    await this.flagTeacherNoShows();
  }

  /**
   * An assigned session whose start time has long passed with no check-in is
   * a teacher no-show: full refund plus goodwill to the customer and a
   * reliability penalty (spec 3.2). The refund itself is raised by the
   * payments module; this marks the state and the audit trail.
   */
  private async flagTeacherNoShows(): Promise<void> {
    const { noShowWaitMin } = this.settings.get('scheduling');
    const now = new Date();
    const today = todayCalendar(now);
    const nowMinutes = minutesOfLocalDay(now);

    const candidates = await this.prisma.bookingSession.findMany({
      where: {
        status: { in: ['ASSIGNED', 'EN_ROUTE'] },
        deletedAt: null,
        checkIn: null,
        OR: [
          { sessionDate: { lt: today } },
          {
            sessionDate: today,
            toMinute: { lt: nowMinutes - noShowWaitMin },
          },
        ],
      },
      select: { id: true, bookingId: true, status: true, instructorId: true },
      take: 100,
    });

    for (const session of candidates) {
      await this.prisma.$transaction(async (tx) => {
        // Only if it is still waiting: a cancellation that landed since the
        // list was read has been refunded and must keep its own status.
        const flagged = await tx.bookingSession.updateMany({
          where: { id: session.id, status: session.status },
          data: {
            status: 'NO_SHOW_TEACHER',
            cancelReason: 'Teacher did not check in',
          },
        });
        if (flagged.count === 0) return;

        await tx.bookingStatusHistory.create({
          data: {
            bookingId: session.bookingId,
            sessionId: session.id,
            fromStatus: session.status,
            toStatus: 'NO_SHOW_TEACHER',
            actorType: 'SYSTEM',
            actorId: session.instructorId,
            reason: 'No check-in recorded after the session window closed',
          },
        });
      });
    }

    if (candidates.length > 0) {
      this.logger.warn(
        `Flagged ${candidates.length} teacher no-show(s) — refunds pending`,
      );
    }
  }
}
