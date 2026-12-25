import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import type { Prisma } from '../../generated/prisma/client';
import { ErrorCode } from '../../common/errors/error-codes';
import { WITHOUT_SESSION_CODES } from './session-codes';
import { countSessions, fullyCompletedWhere } from './session-counts';
import type { ListBookingsQueryDto } from './dto/admin-booking.dto';

/** The admin panel's bookings: the table and one booking's file. */
@Injectable()
export class AdminBookingsService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * The admin booking table (PDF 6.6). `status` matches a booking with any
   * session in that state — a package has many, and the operator is looking
   * for the booking, not the occurrence.
   */
  async listForAdmin(query: ListBookingsQueryDto) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;

    const where: Prisma.BookingWhereInput = {
      deletedAt: null,
      ...(query.paymentStatus && { paymentStatus: query.paymentStatus }),
      // Completed is said of the booking, so one with a session left is not
      // listed (client, 24-12-2026). Any other status matches on one session.
      ...(query.status &&
        (query.status === 'COMPLETED'
          ? fullyCompletedWhere()
          : { sessions: { some: { status: query.status } } })),
      ...(query.q && {
        OR: [
          { code: { contains: query.q, mode: 'insensitive' } },
          { customer: { name: { contains: query.q, mode: 'insensitive' } } },
          { customer: { user: { mobile: { contains: query.q } } } },
        ],
      }),
    };

    const [rows, total] = await this.prisma.$transaction([
      this.prisma.booking.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
        select: {
          id: true,
          code: true,
          type: true,
          sessionCount: true,
          payable: true,
          paymentStatus: true,
          createdAt: true,
          customer: {
            select: {
              id: true,
              name: true,
              user: { select: { mobile: true } },
            },
          },
          service: { select: { id: true, name: true, durationMin: true } },
          sessions: {
            orderBy: { sequence: 'asc' },
            select: {
              id: true,
              sequence: true,
              sessionDate: true,
              fromMinute: true,
              toMinute: true,
              status: true,
              instructor: { select: { id: true, name: true } },
            },
          },
        },
      }),
      this.prisma.booking.count({ where }),
    ]);

    return {
      rows: rows.map((row) => ({
        ...row,
        sessionCounts: countSessions(row.sessions),
      })),
      meta: { page, limit, total, pages: Math.max(1, Math.ceil(total / limit)) },
    };
  }

  /**
   * One booking's file, for support (PDF 6.6 — "access booking details for
   * support purposes"). Carries the status history, which is the acceptance /
   * rejection / cancellation record the same section asks for.
   */
  async getForAdmin(bookingId: string) {
    const booking = await this.prisma.booking.findFirst({
      where: { id: bookingId, deletedAt: null },
      include: {
        service: true,
        address: true,
        customer: {
          select: {
            id: true,
            name: true,
            user: { select: { mobile: true, email: true } },
          },
        },
        sessions: {
          orderBy: { sequence: 'asc' },
          omit: WITHOUT_SESSION_CODES,
          include: {
            instructor: { select: { id: true, name: true, ratingAvg: true } },
          },
        },
        addons: { include: { addon: { select: { name: true } } } },
        statusHistory: { orderBy: { createdAt: 'desc' } },
        payments: {
          orderBy: { createdAt: 'desc' },
          select: {
            id: true,
            amount: true,
            status: true,
            method: true,
            createdAt: true,
          },
        },
      },
    });

    if (!booking) {
      throw new NotFoundException({
        code: ErrorCode.NOT_FOUND,
        message: 'Booking not found',
      });
    }

    return booking;
  }
}
