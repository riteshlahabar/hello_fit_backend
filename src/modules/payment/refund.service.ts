import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { SettingsService } from '../settings/settings.service';
import { ErrorCode } from '../../common/errors/error-codes';
import { sessionStartsAt } from '../../common/dates/calendar';
import { paidForSession, type PaidBooking } from '../booking/paid-share';
import { wasPaid } from '../booking/paid-status';
import {
  computeRefund,
  isCancellable,
  type CancelledBy,
} from '../booking/refund.calculator';
import { lockBooking } from './refund-limit';
import { updateRefundStatus } from './refund-status';
import { SessionCanceller, statusFor } from './session-canceller';
import { SourceRefundService } from './source-refund.service';

/** Of a session's booking, what working out a refund needs. */
const REFUND_BASIS = {
  paymentStatus: true,
  payable: true,
  sessions: {
    orderBy: { sequence: 'asc' },
    select: { id: true, sessionValue: true },
  },
} as const;

const sessionNotFound = () =>
  new NotFoundException({
    code: ErrorCode.NOT_FOUND,
    message: 'Session not found',
  });

@Injectable()
export class RefundService {
  private readonly logger = new Logger(RefundService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly settings: SettingsService,
    private readonly canceller: SessionCanceller,
    private readonly source: SourceRefundService,
  ) {}

  /**
   * Cancels one session and raises the refund the policy slab produces
   * (spec 3.5). Refund to wallet is instant; refund to source goes out
   * through the gateway and settles in 5 to 7 working days.
   *
   * The slab applies to what the customer paid for the session, so its GST
   * comes back and a coupon's share does not. The session is cancelled by a
   * conditional update: of two requests for the same one, only the first gets
   * any money.
   */
  async cancelSession(params: {
    sessionId: string;
    cancelledBy: CancelledBy;
    actorId: string;
    actorType: 'CUSTOMER' | 'INSTRUCTOR' | 'ADMIN' | 'SYSTEM';
    reason: string;
    /** Customer preference; wallet is the default per spec 3.5. */
    mode?: 'WALLET' | 'SOURCE';
  }) {
    const session = await this.prisma.bookingSession.findFirst({
      where: { id: params.sessionId, deletedAt: null },
      include: {
        checkIn: { select: { id: true } },
        booking: {
          select: { id: true, code: true, customerId: true, ...REFUND_BASIS },
        },
      },
    });

    if (!session) throw sessionNotFound();

    if (!isCancellable(session.status)) {
      throw new BadRequestException({
        code: ErrorCode.VALIDATION_FAILED,
        message: `A ${session.status} session cannot be cancelled`,
      });
    }

    const { booking } = session;
    const outcome = this.outcomeFor(session, params.cancelledBy);
    const mode = params.mode ?? outcome.mode;

    const result = await this.prisma.$transaction(async (tx) => {
      // Before the session row, the order a payment takes them in.
      await lockBooking(tx, booking.id);

      const done = await this.canceller.cancel(tx, {
        ...params,
        session,
        // Nothing was paid yet, nothing to refund: the slot just goes back.
        booking: { ...booking, paid: wasPaid(booking.paymentStatus) },
        outcome,
        mode,
      });

      if (done.refund) await updateRefundStatus(tx, booking.id);
      return done;
    });

    if (result.refund && mode === 'SOURCE') {
      await this.source.send(result.refund.id, booking.id, result.amount);
    }

    const status = statusFor(params.cancelledBy);
    this.logger.log(
      `Session ${session.id} → ${status}; refund ${result.amount} (${outcome.slab}, ${mode})`,
    );

    return {
      sessionId: session.id,
      status,
      refund: {
        slab: outcome.slab,
        percent: outcome.percent,
        amount: result.amount,
        goodwillCredit: outcome.goodwillCredit,
        mode,
        applied: Boolean(result.refund),
      },
      walletBalance: result.walletEntry?.runningBalance ?? null,
    };
  }

  /**
   * What a cancellation would cost, without doing it — the app shows this
   * before the customer confirms (spec 6.2, Bookings tab).
   */
  async previewCancellation(customerId: string, sessionId: string) {
    const session = await this.prisma.bookingSession.findFirst({
      where: { id: sessionId, deletedAt: null, booking: { customerId } },
      include: {
        checkIn: { select: { id: true } },
        booking: { select: REFUND_BASIS },
      },
    });

    if (!session) throw sessionNotFound();

    const outcome = this.outcomeFor(session, 'CUSTOMER');

    return {
      sessionId,
      sessionValue: Number(session.sessionValue),
      cancellable: isCancellable(session.status),
      slab: outcome.slab,
      refundPercent: outcome.percent,
      refundAmount: wasPaid(session.booking.paymentStatus) ? outcome.amount : 0,
      mode: outcome.mode,
    };
  }

  private outcomeFor(
    session: {
      id: string;
      sessionDate: Date;
      fromMinute: number;
      checkIn: { id: string } | null;
      booking: PaidBooking;
    },
    cancelledBy: CancelledBy,
  ) {
    return computeRefund(
      {
        paidAmount: paidForSession(session.id, session.booking),
        startsAt: sessionStartsAt(session.sessionDate, session.fromMinute),
        now: new Date(),
        cancelledBy,
        hasCheckedIn: Boolean(session.checkIn),
      },
      this.settings.get('refundSlabs'),
    );
  }
}
