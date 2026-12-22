import { Injectable } from '@nestjs/common';
import { todayCalendar } from '../../common/dates/calendar';
import { formatDate } from '../../common/dates/format';
import { PrismaService } from '../../prisma/prisma.service';
import { SettingsService } from '../settings/settings.service';
import { rangeLimits, type RangeLimits } from './range.limits';
import { resolveCaller } from './instructor-gate';
import { monthBounds } from './month-bounds';
import { RULE_SELECT } from './range-rows';
import { sessionGapOf } from './session-gap';
import {
  coveredDaysBetween,
  toRangeViews,
  type RangeView,
  type RuleRow,
} from './availability.view';

export interface AvailabilityMonthView {
  /** Echoed `mm-yyyy`, so the screen can label what it asked for. */
  month: string;
  ranges: RangeView[];
  /** `dd-mm-yyyy` days in this month a range covers — the calendar's dots. */
  coveredDays: string[];
  blockedDays: { id: string; date: string; reason: string | null }[];
  /** False while the application is pending: the screen renders read-only. */
  canEdit: boolean;
  /**
   * Today in Asia/Kolkata, `dd-mm-yyyy`. The screen refuses a From date in
   * the past before it posts, and a handset clock is not the authority on
   * what day it is here.
   */
  today: string;
  /** Break between sessions in force, in minutes: the trainer's or the default. */
  sessionGapMin: number;
  /** What a save is allowed to contain — `range.limits.ts`. */
  limits: RangeLimits;
}

/**
 * Page 67's read model, split from the write side so each stays one
 * responsibility — and because the screen reads this on every month change
 * while it writes once a press.
 */
@Injectable()
export class AvailabilityReadService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly settings: SettingsService,
  ) {}

  /** Readable at any onboarding stage — see `instructor-gate.ts`. */
  async listMonth(
    userId: string,
    month: string | undefined,
  ): Promise<AvailabilityMonthView> {
    const caller = await resolveCaller(this.prisma, userId);
    const { monthStart, monthEnd, label } = monthBounds(month);
    const policy = this.settings.get('scheduling');

    // Every range that *touches* the month, not only those starting in it: a
    // range saved in November and running to January must dot December too.
    const rows = (await this.prisma.availabilityRule.findMany({
      where: {
        instructorId: caller.instructorId,
        isActive: true,
        deletedAt: null,
        effectiveFrom: { lte: monthEnd },
        OR: [{ effectiveTo: null }, { effectiveTo: { gte: monthStart } }],
      },
      select: RULE_SELECT,
      orderBy: [{ effectiveFrom: 'asc' }, { weekday: 'asc' }],
    })) as RuleRow[];

    const blocked = await this.prisma.availabilityOverride.findMany({
      where: {
        instructorId: caller.instructorId,
        isBlocked: true,
        date: { gte: monthStart, lte: monthEnd },
      },
      select: { id: true, date: true, reason: true },
      orderBy: { date: 'asc' },
    });

    return {
      month: label,
      ranges: toRangeViews(rows),
      coveredDays: coveredDaysBetween(rows, monthStart, monthEnd),
      blockedDays: blocked.map((row) => ({
        id: row.id,
        date: formatDate(row.date),
        reason: row.reason,
      })),
      canEdit: caller.approved,
      today: formatDate(todayCalendar()),
      sessionGapMin: sessionGapOf(caller.sessionGapMin, policy),
      limits: rangeLimits(policy),
    };
  }
}
