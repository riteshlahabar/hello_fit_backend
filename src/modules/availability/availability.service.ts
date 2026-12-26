import { Injectable } from '@nestjs/common';
import type { Prisma } from '../../generated/prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { SettingsService } from '../settings/settings.service';
import { calendarDayOf } from '../../common/dates/calendar';
import { OCCUPYING_STATUSES } from './occupying-statuses';
import { sessionGapOf } from './session-gap';

interface SlotCheck {
  instructorId: string;
  date: Date;
  fromMinute: number;
  toMinute: number;
  /** Exclude the session being accepted or moved from its own clash check. */
  excludeSessionId?: string;
}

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
   * Re-checks one teacher against one slot, because the slot list the customer
   * saw may be seconds stale. Called inside the transaction that writes the
   * session, with `lockTrainerSlots` held: that keeps the answer true.
   */
  async isSlotStillFree(
    tx: Prisma.TransactionClient,
    params: SlotCheck,
  ): Promise<boolean> {
    const dayStart = calendarDayOf(params.date);

    const instructor = await tx.instructorProfile.findFirst({
      where: { id: params.instructorId, deletedAt: null, status: 'ACTIVE' },
      select: { dailySessionCap: true, sessionGapMin: true },
    });

    if (!instructor) return false;

    const buffer = (await this.isAlreadyTheirs(tx, params, dayStart))
      ? 0
      : sessionGapOf(instructor.sessionGapMin, this.settings.get('scheduling'));

    // One query: any session whose buffered window overlaps the requested
    // window means the teacher is unavailable.
    const clashing = await tx.bookingSession.count({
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

    const onLeave = await tx.leave.count({
      where: {
        instructorId: params.instructorId,
        status: 'APPROVED',
        fromDate: { lte: dayStart },
        toDate: { gte: dayStart },
      },
    });

    if (onLeave > 0) return false;

    const sessionsToday = await tx.bookingSession.count({
      where: {
        instructorId: params.instructorId,
        sessionDate: dayStart,
        deletedAt: null,
        status: { in: [...OCCUPYING_STATUSES, 'COMPLETED'] },
      },
    });

    return sessionsToday < instructor.dailySessionCap;
  }

  /**
   * A session this teacher already holds at this very time is an existing
   * booking — a customer's direct request waiting for Accept. The break was
   * judged when it was booked and applies to new bookings only, so a break set
   * or raised since must not leave a paid booking nobody can accept.
   */
  private async isAlreadyTheirs(
    tx: Prisma.TransactionClient,
    params: SlotCheck,
    sessionDate: Date,
  ): Promise<boolean> {
    if (!params.excludeSessionId) return false;

    const held = await tx.bookingSession.count({
      where: {
        id: params.excludeSessionId,
        instructorId: params.instructorId,
        sessionDate,
        fromMinute: params.fromMinute,
        toMinute: params.toMinute,
        deletedAt: null,
        status: { in: [...OCCUPYING_STATUSES] },
      },
    });

    return held > 0;
  }
}

/** @deprecated Use the helpers in common/dates/calendar instead. */
export { calendarDayOf as startOfDay } from '../../common/dates/calendar';
