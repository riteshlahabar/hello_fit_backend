import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { ErrorCode } from '../../common/errors/error-codes';
import { AssignmentService } from '../assignment/assignment.service';
import { BookingNotifications } from './booking.notifications';
import { markBookingPaid, type PaidSession } from './mark-paid';

/** Marking a booking paid, and offering its sessions once it is. */
@Injectable()
export class BookingPaymentService {
  private readonly logger = new Logger('BookingService');

  constructor(
    private readonly prisma: PrismaService,
    private readonly assignment: AssignmentService,
    private readonly notifier: BookingNotifications,
  ) {}

  /**
   * Marks a booking paid and releases its sessions into the assignment
   * queue. The payments module will call this from the verified Razorpay
   * webhook; until then it is reachable from the admin panel, which is also
   * how a cash or manual payment is recorded.
   *
   * `invoiceNo` is passed in rather than looked up: the payment paths hold the
   * invoice they just raised, and the admin "mark paid" route raises none, so
   * the confirmation message quotes one only when one exists.
   */
  async confirmPayment(
    bookingId: string,
    actorId: string,
    actorType: 'ADMIN' | 'SYSTEM',
    invoiceNo?: string,
  ) {
    const booking = await this.prisma.booking.findFirst({
      where: { id: bookingId, deletedAt: null },
      select: { id: true, code: true },
    });

    if (!booking) {
      throw new NotFoundException({
        code: ErrorCode.NOT_FOUND,
        message: 'Booking not found',
      });
    }

    const sessions = await this.prisma.$transaction((tx) =>
      markBookingPaid(tx, bookingId, { actorId, actorType }),
    );

    if (!sessions) {
      throw new BadRequestException({
        code: ErrorCode.DUPLICATE_RESOURCE,
        message: 'This booking is already paid',
      });
    }

    return this.offerPaidSessions(booking, sessions, invoiceNo);
  }

  /**
   * What follows once a booking has been marked paid: its sessions are
   * offered and the customer is told. Outside the payment's transaction, so
   * that neither can undo a payment.
   */
  async offerPaidSessions(
    booking: { id: string; code: string },
    sessions: PaidSession[],
    invoiceNo?: string,
  ) {
    const bookingId = booking.id;

    // Offer each session. Two paths, and which one runs is decided by whether
    // the customer picked a provider:
    //
    //   picked  → a DIRECT request that provider accepts or rejects (§4.7).
    //             Until 20-11-2026 `create` simply wrote `instructorId` onto
    //             the session and `offerNextCandidate` refused it as already
    //             assigned, so a chosen provider was never asked at all — the
    //             marketplace's accept/reject step did not exist.
    //   not     → the ranked auto-assign cascade, unchanged.
    //
    // Failures are logged rather than thrown: the money is taken and the
    // booking is valid, so an unoffered session belongs in the admin queue,
    // not in a failed HTTP response.
    const offers = [];
    for (const session of sessions) {
      const chosen = session.instructorId;

      const offer = await (
        chosen
          ? this.assignment.offerDirect(session.id, chosen)
          : this.assignment.offerNextCandidate(session.id)
      ).catch((error: unknown) => {
        this.logger.error(
          `${chosen ? 'Direct request' : 'Auto-assign'} failed for session ${session.id}`,
          error instanceof Error ? error.stack : String(error),
        );
        return null;
      });

      offers.push({
        sessionId: session.id,
        offered: Boolean(offer),
        mode: chosen ? ('DIRECT' as const) : ('AUTO' as const),
      });
    }

    this.logger.log(
      `Booking ${booking.code} confirmed: ${offers.filter((o) => o.offered).length}/${offers.length} session(s) offered`,
    );

    await this.notifier.confirmed(bookingId, invoiceNo ?? null);

    return { bookingId, paymentStatus: 'PAID' as const, offers };
  }
}
