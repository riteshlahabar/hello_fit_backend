import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { ErrorCode } from '../../common/errors/error-codes';
import { todayCalendar } from '../../common/dates/calendar';
import { QuestionAnswerService } from '../questionnaire/question-answer.service';
import { ITS_LATE_REFUND } from './late-payment';
import { customerPaymentStatus } from './paid-status';
import { withCustomerCodes } from './session-codes';

/** The customer's own bookings: the list and one in full. */
@Injectable()
export class CustomerBookingsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly questionnaire: QuestionAnswerService,
  ) {}

  /** Customer's own bookings, newest first. */
  async listForCustomer(
    customerId: string,
    filter: { status?: 'upcoming' | 'completed' | 'cancelled' },
  ) {
    const today = todayCalendar();

    const statusFilter = (() => {
      switch (filter.status) {
        case 'completed':
          return { status: { in: ['COMPLETED' as const] } };
        case 'cancelled':
          return {
            status: {
              in: [
                'CANCELLED_BY_CUSTOMER' as const,
                'CANCELLED_BY_TEACHER' as const,
                'CANCELLED_BY_ADMIN' as const,
                'NO_SHOW_CUSTOMER' as const,
                'NO_SHOW_TEACHER' as const,
              ],
            },
          };
        case 'upcoming':
          return { sessionDate: { gte: today } };
        default:
          return {};
      }
    })();

    const bookings = await this.prisma.booking.findMany({
      where: {
        customerId,
        deletedAt: null,
        ...(filter.status ? { sessions: { some: statusFilter } } : {}),
      },
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        code: true,
        type: true,
        payable: true,
        paymentStatus: true,
        createdAt: true,
        // Present only when a payment raised one: "View receipt" needs it.
        invoices: { select: { id: true }, take: 1 },
        refunds: ITS_LATE_REFUND,
        service: {
          select: { id: true, name: true, durationMin: true, categoryId: true },
        },
        // The customer's own list shows who the session is with and where —
        // the detail route already selected both; the list did not, which
        // left "My Bookings" unable to name the provider without an N+1.
        address: { select: { label: true, city: { select: { name: true } } } },
        sessions: {
          orderBy: { sequence: 'asc' },
          select: {
            id: true,
            sequence: true,
            sessionDate: true,
            fromMinute: true,
            toMinute: true,
            status: true,
            // The customer's own code for the session, which the teacher asks
            // for at the door (client, 27-11-2026: "show this code on
            // customer app"). The detail route has always returned it — it
            // uses `include` — and this list is where "My Bookings" needs it,
            // so the next session's code is readable without opening the
            // booking. It is the customer's own secret and only ever reaches
            // the customer who owns the booking: `listForCustomer` is scoped
            // by `customerId`, which the controller resolves from the token.
            // Which of the two leaves the server is `withCustomerCodes`'s
            // decision, below.
            checkInOtp: true,
            checkOutOtp: true,
            instructor: { select: { id: true, name: true } },
          },
        },
      },
    });

    return this.questionnaire.withAnswersDue(
      bookings.map(({ refunds: late, ...booking }) => ({
        ...booking,
        paymentStatus: customerPaymentStatus(booking.paymentStatus, late.length > 0),
        sessions: booking.sessions.map(withCustomerCodes),
      })),
    );
  }

  /** Full detail for one booking, scoped to its owner. */
  async getForCustomer(customerId: string, bookingId: string) {
    const booking = await this.prisma.booking.findFirst({
      where: { id: bookingId, customerId, deletedAt: null },
      include: {
        service: true,
        address: true,
        sessions: {
          orderBy: { sequence: 'asc' },
          include: {
            instructor: {
              select: {
                id: true,
                name: true,
                photoUrl: true,
                ratingAvg: true,
                languages: true,
              },
            },
          },
        },
        addons: { include: { addon: { select: { name: true } } } },
        refunds: ITS_LATE_REFUND,
      },
    });

    if (!booking) {
      throw new NotFoundException({
        code: ErrorCode.NOT_FOUND,
        message: 'Booking not found',
      });
    }

    // The questionnaire's after-booking set (client docx, 10-12-2026).
    const afterBookingAnswered =
      await this.questionnaire.afterBookingAnswered(booking.id);

    const { refunds: late, ...shown } = booking;
    return {
      ...shown,
      paymentStatus: customerPaymentStatus(booking.paymentStatus, late.length > 0),
      sessions: booking.sessions.map(withCustomerCodes),
      afterBookingAnswered,
    };
  }
}
