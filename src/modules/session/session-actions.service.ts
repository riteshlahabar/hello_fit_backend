import { Injectable, NotFoundException } from '@nestjs/common';
import { todayCalendar } from '../../common/dates/calendar';
import { formatDateTime } from '../../common/dates/format';
import { ErrorCode } from '../../common/errors/error-codes';
import { PrismaService } from '../../prisma/prisma.service';
import { RefundService } from '../payment/refund.service';
import {
  isCompletableByTrainer,
  isStartableByTrainer,
} from '../trainer-app/trainer-view';
import { requireStarted } from './client-absent.rule';
import { SessionCodeLock } from './session-code.lock';
import { endRefusal, startRefusal } from './session-code.rules';
import { SessionStartService } from './session-start.service';
import { SessionService } from './session.service';

/**
 * Page 32's buttons — **Start session**, **End session** (client,
 * 24-12-2026) and **Cancel** (client, 23-11-2026).
 *
 * Two codes, both the customer's: the Start OTP opens the session and only
 * then is the customer shown the End OTP, which closes it and raises the
 * earning. **No geo-fence on either** (client, 23-11-2026): a code is proof
 * that the two of them met.
 *
 * The statuses each button accepts are in `trainer-view.ts`, next to the
 * bucket map the screen draws from, so a button's presence and its route's
 * guard can never disagree.
 */
@Injectable()
export class SessionActionsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly sessions: SessionService,
    private readonly starts: SessionStartService,
    private readonly refunds: RefundService,
    private readonly codes: SessionCodeLock,
  ) {}

  /** Start session. Writes `IN_PROGRESS` and the start time. */
  async start(instructorId: string, sessionId: string, otp: string) {
    const session = await this.requireOwn(instructorId, sessionId);
    const today = todayCalendar();

    if (!isStartableByTrainer(session.status, session.sessionDate, today)) {
      throw startRefusal(session, today);
    }

    await this.codes.check(session.id, 'Start OTP', session.checkInOtp, otp);

    const { checkIn } = await this.starts.begin({
      session,
      instructorId,
      reason:
        session.status === 'NO_SHOW_TEACHER'
          ? 'Started with the Start OTP after an automatic no-show flag'
          : 'Started with the Start OTP',
    });

    return {
      sessionId: session.id,
      status: 'IN_PROGRESS' as const,
      startedAt: formatDateTime(checkIn.checkInAt),
    };
  }

  /** End session. Writes `COMPLETED` and the earning row. */
  async complete(instructorId: string, sessionId: string, otp: string) {
    const session = await this.requireOwn(instructorId, sessionId);
    const today = todayCalendar();

    if (!isCompletableByTrainer(session.status, session.sessionDate, today)) {
      throw endRefusal(session, today);
    }

    await this.codes.check(session.id, 'End OTP', session.checkOutOtp, otp);

    const completedAt = new Date();

    return this.sessions.completeSession({
      session,
      instructorId,
      completedAt,
      ...(session.checkIn && {
        actualDurationMin: minutesBetween(session.checkIn.checkInAt, completedAt),
      }),
      actorType: 'INSTRUCTOR',
      reason: 'Completed with the End OTP',
    });
  }

  /**
   * The Cancel button. The reason decides the status: a client who was not
   * there is a `NO_SHOW_CUSTOMER` (charged per policy, no refund, and only
   * once the session's start time has come), anything
   * else is `CANCELLED_BY_TEACHER` (full refund plus goodwill, and the
   * trainer loses the earning). Both slabs come from settings — the
   * arithmetic is `RefundService`'s, including which statuses it will act on.
   */
  async cancel(
    instructorId: string,
    sessionId: string,
    input: { reason: string; clientAbsent?: boolean },
  ) {
    const session = await this.requireOwn(instructorId, sessionId);

    if (input.clientAbsent) requireStarted(session);

    return this.refunds.cancelSession({
      sessionId: session.id,
      cancelledBy: input.clientAbsent ? 'CUSTOMER_NO_SHOW' : 'INSTRUCTOR',
      actorId: instructorId,
      actorType: 'INSTRUCTOR',
      reason: input.reason,
    });
  }

  /** The trainer may only close a session that is his own. */
  private async requireOwn(instructorId: string, sessionId: string) {
    const session = await this.prisma.bookingSession.findFirst({
      where: { id: sessionId, instructorId, deletedAt: null },
      select: {
        id: true,
        bookingId: true,
        status: true,
        sessionDate: true,
        serviceId: true,
        sessionValue: true,
        fromMinute: true,
        checkInOtp: true,
        checkOutOtp: true,
        checkIn: { select: { checkInAt: true } },
      },
    });

    if (!session) {
      throw new NotFoundException({
        code: ErrorCode.NOT_FOUND,
        message: 'Booking not found',
      });
    }

    return session;
  }
}

/** Whole minutes, never less than one. */
function minutesBetween(from: Date, to: Date): number {
  return Math.max(1, Math.round((to.getTime() - from.getTime()) / 60_000));
}
