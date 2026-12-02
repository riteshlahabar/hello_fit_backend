import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { PrismaService } from '../../prisma/prisma.service';
import { NotificationService } from '../notification/notification.service';
import {
  addCalendarDays,
  calendarDaysBetween,
  todayCalendar,
} from '../../common/dates/calendar';
import { formatDate } from '../../common/dates/format';
import { IST_ZONE } from '../../common/dates/timezone';
import { coveredDaysBetween, type RuleRow } from './availability.view';
import { monthOf, nextMonthBounds, isLastSundayOfMonth } from './reminder-dates';

/** How many trainers one sweep handles. Raise when the roster outgrows it. */
const SWEEP_LIMIT = 500;

/**
 * The Sunday availability reminder (client, 02-12-2026):
 * *"notification on every sunday for weekly and monthly schedule."*
 *
 * **Every approved trainer, set or not** — the client chose the routine prompt
 * over a gap alert, so a trainer whose week is already saved still hears about
 * the week ahead. The message carries `daysCovered`, so the two cases read
 * differently even though both are sent.
 *
 * The monthly one rides the same firing, on the **last** Sunday of the month,
 * and is about the month *ahead* — a reminder for next month sent on its first
 * Sunday would arrive after the days it is asking about had started.
 *
 * `timeZone` is explicit — `IST_ZONE` from `common/dates/timezone.ts`, the
 * project's one definition of Asia/Kolkata since 02-12-2026. "Sunday" has to
 * mean Sunday in India or the reminder lands on Saturday evening. The only
 * other wall-clock cron is the 07:00 document-expiry sweep, which now says
 * the same thing; the rest fire on an interval, where the zone is moot.
 */
@Injectable()
export class AvailabilityReminderService {
  private readonly logger = new Logger(AvailabilityReminderService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationService,
  ) {}

  @Cron('0 9 * * 0', { timeZone: IST_ZONE })
  async run(): Promise<void> {
    try {
      const today = todayCalendar();
      await this.remindWeekly(today);

      if (isLastSundayOfMonth(today)) {
        await this.remindMonthly(today);
      }
    } catch (error) {
      // A failed reminder must never take the scheduler down with it — the
      // same shape as `document-expiry.service.ts`.
      this.logger.error(
        'Availability reminder sweep failed',
        error instanceof Error ? error.stack : String(error),
      );
    }
  }

  /** The seven days from tomorrow — the week the trainer is being asked about. */
  private async remindWeekly(today: Date): Promise<void> {
    const weekFrom = addCalendarDays(today, 1);
    const weekTo = addCalendarDays(today, 7);

    for (const trainer of await this.approvedTrainers()) {
      const covered = coveredDaysBetween(
        this.rulesCovering(trainer.availabilityRules, weekFrom, weekTo),
        weekFrom,
        weekTo,
      );

      await this.notifications.emit('availability.weekly_reminder', {
        instructor: { instructorId: trainer.id },
        data: {
          weekFrom: formatDate(weekFrom),
          weekTo: formatDate(weekTo),
          daysCovered: covered.length,
        },
      });
    }

    this.logger.log(
      `Weekly availability reminder sent for ${formatDate(weekFrom)} to ${formatDate(weekTo)}`,
    );
  }

  private async remindMonthly(today: Date): Promise<void> {
    const { monthStart, monthEnd } = nextMonthBounds(today);

    for (const trainer of await this.approvedTrainers()) {
      const covered = coveredDaysBetween(
        this.rulesCovering(trainer.availabilityRules, monthStart, monthEnd),
        monthStart,
        monthEnd,
      );

      await this.notifications.emit('availability.monthly_reminder', {
        instructor: { instructorId: trainer.id },
        data: {
          monthName: monthOf(monthStart),
          monthFrom: formatDate(monthStart),
          monthTo: formatDate(monthEnd),
          daysCovered: covered.length,
        },
      });
    }

    this.logger.log(
      `Monthly availability reminder sent for ${monthOf(monthStart)}`,
    );
  }

  /**
   * Every trainer who may actually publish availability, with their rules in
   * the same read — one query per sweep, not one per trainer.
   */
  private approvedTrainers() {
    return this.prisma.instructorProfile.findMany({
      where: {
        deletedAt: null,
        status: 'ACTIVE',
        onboardingStage: 'APPROVED',
      },
      take: SWEEP_LIMIT,
      select: {
        id: true,
        availabilityRules: {
          where: { isActive: true, deletedAt: null },
          select: {
            rangeId: true,
            weekday: true,
            startMinute: true,
            endMinute: true,
            effectiveFrom: true,
            effectiveTo: true,
          },
        },
      },
    });
  }

  /** Rules whose effective window overlaps the span being asked about. */
  private rulesCovering(rules: RuleRow[], from: Date, to: Date): RuleRow[] {
    return rules.filter(
      (rule) =>
        calendarDaysBetween(rule.effectiveFrom, to) >= 0 &&
        (rule.effectiveTo === null ||
          calendarDaysBetween(from, rule.effectiveTo) >= 0),
    );
  }
}
