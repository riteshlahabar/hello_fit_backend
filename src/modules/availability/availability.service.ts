import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { SettingsService } from '../settings/settings.service';
import { calendarDayOf } from '../../common/dates/calendar';
import { OCCUPYING_STATUSES } from './occupying-statuses';

/** The slot grid itself is `SlotDaysService`; this is one teacher, one slot. */
@Injectable()
export class AvailabilityService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly settings: SettingsService,
  ) {}

  /**
   * Has this provider published any availability at all?
   *
   * Asked only when a slot grid came back empty for one chosen provider, so
   * the customer can be told *"this trainer has not published availability"*
   * rather than being shown a blank box they read as a broken screen. Since
   * 02-12-2026 an empty rule set is a real state with a real cause, not the
   * by-construction emptiness it used to be (`default-window.ts`).
   */
  async hasPublishedAvailability(instructorId: string): Promise<boolean> {
    const count = await this.prisma.availabilityRule.count({
      where: { instructorId, isActive: true, deletedAt: null },
    });

    return count > 0;
  }

  /**
   * Re-checks one teacher against one slot. Called inside the booking
   * transaction, because the slot list the customer saw may be seconds stale.
   */
  async isSlotStillFree(params: {
    instructorId: string;
    date: Date;
    fromMinute: number;
    toMinute: number;
    /** Exclude a session being rescheduled from its own clash check. */
    excludeSessionId?: string;
  }): Promise<boolean> {
    const scheduling = this.settings.get('scheduling');
    const dayStart = calendarDayOf(params.date);

    const instructor = await this.prisma.instructorProfile.findFirst({
      where: { id: params.instructorId, deletedAt: null, status: 'ACTIVE' },
      select: { dailySessionCap: true },
    });

    if (!instructor) return false;

    const buffer = scheduling.defaultTravelBufferMin;

    // One query: any session whose buffered window overlaps the requested
    // window means the teacher is unavailable.
    const clashing = await this.prisma.bookingSession.count({
      where: {
        instructorId: params.instructorId,
        sessionDate: dayStart,
        deletedAt: null,
        status: { in: [...OCCUPYING_STATUSES] },
        ...(params.excludeSessionId ? { id: { not: params.excludeSessionId } } : {}),
        fromMinute: { lt: params.toMinute + buffer },
        toMinute: { gt: params.fromMinute - buffer },
      },
    });

    if (clashing > 0) return false;

    const onLeave = await this.prisma.leave.count({
      where: {
        instructorId: params.instructorId,
        status: 'APPROVED',
        fromDate: { lte: dayStart },
        toDate: { gte: dayStart },
      },
    });

    if (onLeave > 0) return false;

    const sessionsToday = await this.prisma.bookingSession.count({
      where: {
        instructorId: params.instructorId,
        sessionDate: dayStart,
        deletedAt: null,
        status: { in: [...OCCUPYING_STATUSES, 'COMPLETED'] },
      },
    });

    return sessionsToday < instructor.dailySessionCap;
  }

}

/** @deprecated Use the helpers in common/dates/calendar instead. */
export { calendarDayOf as startOfDay } from '../../common/dates/calendar';
