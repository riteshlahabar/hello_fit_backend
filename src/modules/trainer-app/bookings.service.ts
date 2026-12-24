import { Injectable, NotFoundException } from '@nestjs/common';
import { todayCalendar } from '../../common/dates/calendar';
import { ErrorCode } from '../../common/errors/error-codes';
import { PrismaService } from '../../prisma/prisma.service';
import type { Prisma } from '../../generated/prisma/client';
import { isCancellable } from '../booking/refund.calculator';
import { bookingOverviews, countTabs } from './booking-overview';
import {
  listedWhere,
  OVERVIEW,
  type BookingListFilter,
} from './bookings.query';
import {
  toBookingGroups,
  toBookingRow,
  summariseBuckets,
} from './bookings.view';
import {
  BOOKING_BUCKETS,
  isCompletableByTrainer,
  isStartableByTrainer,
} from './trainer-view';

/** Every status a trainer screen can show — i.e. not an unpaid session. */
const VISIBLE = Object.values(BOOKING_BUCKETS).flat();

const ROW = {
  id: true,
  sessionDate: true,
  fromMinute: true,
  toMinute: true,
  durationMin: true,
  status: true,
  sessionValue: true,
  service: { select: { id: true, name: true } },
  address: {
    select: {
      area: { select: { name: true } },
      city: { select: { name: true } },
    },
  },
  booking: {
    select: {
      id: true,
      code: true,
      participantCount: true,
      customer: { select: { id: true, name: true } },
    },
  },
} satisfies Prisma.BookingSessionSelect;

/** Pages 30 (All Bookings), 32 (Booking Details) and 37 (Booking History). */
@Injectable()
export class TrainerBookingsService {
  constructor(private readonly prisma: PrismaService) {}

  async list(
    instructorId: string,
    filter: BookingListFilter,
  ) {
    // Every session of this trainer's that a screen can show, on any tab.
    const mine = {
      instructorId,
      deletedAt: null,
      status: { in: VISIBLE },
    } satisfies Prisma.BookingSessionWhereInput;

    const where = listedWhere(mine, filter);

    const [rows, counts] = await Promise.all([
      this.prisma.bookingSession.findMany({
        where,
        // Only which 200 are read; `toBookingGroups` sets the order shown.
        orderBy: [{ sessionDate: 'desc' }, { fromMinute: 'desc' }],
        take: 200,
        select: ROW,
      }),
      this.prisma.bookingSession.groupBy({
        by: ['bookingId', 'status'],
        where: mine,
        _count: { _all: true },
      }),
    ]);

    const today = todayCalendar();
    // The whole of each listed booking, which the tab may have cut down.
    const overviews = bookingOverviews(
      await this.prisma.bookingSession.findMany({
        where: {
          ...mine,
          bookingId: { in: [...new Set(rows.map((row) => row.booking.id))] },
        },
        select: OVERVIEW,
      }),
      today,
    );
    const groups = toBookingGroups(rows, today).map((group) => ({
      ...group,
      ...overviews.get(group.bookingId),
    }));

    // `count` is the number of cards, and `sessionCount` the number of rows
    // behind them (client, 27-11-2026: one card per booking). `summary`
    // keeps counting sessions for the apps already installed; `tabs` counts
    // the bookings each tab lists, which is what the tiles show now.
    return {
      data: groups,
      meta: {
        count: groups.length,
        sessionCount: rows.length,
        summary: summariseBuckets(counts),
        tabs: countTabs(counts),
      },
    };
  }

  /** Page 32 — Booking Details. */
  async detail(instructorId: string, sessionId: string) {
    const row = await this.prisma.bookingSession.findFirst({
      where: { id: sessionId, instructorId, deletedAt: null },
      select: {
        ...ROW,
        notesByInstructor: true,
        booking: {
          select: {
            ...ROW.booking.select,
            sessionCount: true,
            preferences: true,
            // Page 32's "Fitness goals" card. Real columns on
            // `CustomerProfile`; see the same select in `requests.service.ts`.
            customer: {
              select: {
                ...ROW.booking.select.customer.select,
                goal: true,
                healthNotes: true,
              },
            },
          },
        },
        assignments: {
          where: { instructorId },
          orderBy: { offeredAt: 'desc' },
          take: 1,
          select: {
            id: true,
            mode: true,
            response: true,
            declineReason: true,
          },
        },
      },
    });

    if (!row) {
      throw new NotFoundException({
        code: ErrorCode.NOT_FOUND,
        message: 'Booking not found',
      });
    }

    const offer = row.assignments[0];
    const today = todayCalendar();

    return {
      ...toBookingRow(row),
      sessionCount: row.booking.sessionCount,
      notes: row.notesByInstructor,
      /**
       * Page 32's buttons: Start session, End session and Cancel. All are
       * answered here so the screen never has to hold a copy of the rule.
       */
      canStart: isStartableByTrainer(row.status, row.sessionDate, today),
      canComplete: isCompletableByTrainer(row.status, row.sessionDate, today),
      canCancel: isCancellable(row.status),
      goal: row.booking.customer.goal,
      healthNotes: row.booking.customer.healthNotes,
      /** Gender, language, "same teacher" — whatever the customer asked for. */
      preferences: row.booking.preferences ?? null,
      /** Non-null means this booking still owes the trainer an answer. */
      request: offer
        ? {
            id: offer.id,
            mode: offer.mode,
            response: offer.response,
            reason: offer.declineReason,
          }
        : null,
    };
  }
}
