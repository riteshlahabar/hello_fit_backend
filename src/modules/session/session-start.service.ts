import { ConflictException, Injectable } from '@nestjs/common';
import { sessionStartsAt } from '../../common/dates/calendar';
import { ErrorCode } from '../../common/errors/error-codes';
import type { SessionStatus } from '../../generated/prisma/enums';
import { PrismaService } from '../../prisma/prisma.service';
import { mintCodeOtherThan } from '../booking/session-codes';

/** Where the trainer stood. Only the old check-in route sends it. */
interface StartLocation {
  checkInLat?: number;
  checkInLng?: number;
  geoVerified: boolean;
  overrideReason?: string | null;
}

/**
 * The one way a session becomes `IN_PROGRESS`, for page 32's Start session
 * and the older check-in route. The caller has already checked the code, the
 * day and that the session is the trainer's own.
 */
@Injectable()
export class SessionStartService {
  constructor(private readonly prisma: PrismaService) {}

  async begin(params: {
    session: {
      id: string;
      bookingId: string;
      status: string;
      sessionDate: Date;
      fromMinute: number;
      checkInOtp: string | null;
      checkOutOtp: string | null;
    };
    instructorId: string;
    reason: string;
    remark?: string | null;
    location?: StartLocation;
  }) {
    const { session, instructorId } = params;
    const now = new Date();
    const scheduled = sessionStartsAt(session.sessionDate, session.fromMinute);
    // Minutes late against the scheduled start, for the punctuality metric.
    const lateMinutes = Math.max(
      0,
      Math.round((now.getTime() - scheduled.getTime()) / 60_000),
    );

    return this.prisma.$transaction(async (tx) => {
      // Only from the status the caller checked, so a double tap starts once.
      const claimed = await tx.bookingSession.updateMany({
        where: { id: session.id, status: session.status as SessionStatus },
        data: {
          status: 'IN_PROGRESS',
          // A booking made while this version was being deployed has none.
          ...(session.checkOutOtp
            ? {}
            : { checkOutOtp: mintCodeOtherThan(session.checkInOtp) }),
        },
      });

      if (claimed.count === 0) {
        throw new ConflictException({
          code: ErrorCode.DUPLICATE_RESOURCE,
          message: 'This session has just been updated. Refresh and check it.',
        });
      }

      const start = {
        instructorId,
        checkInAt: now,
        geoVerified: false,
        otpUsed: true,
        lateMinutes,
        ...params.location,
      };
      const checkIn = await tx.checkIn.upsert({
        where: { sessionId: session.id },
        create: { sessionId: session.id, ...start },
        update: start,
      });

      // An offer still waiting for an answer is moot, as when a session is
      // cancelled: answering it later would pull the session out of progress.
      await tx.assignment.updateMany({
        where: { sessionId: session.id, response: 'PENDING' },
        data: { response: 'CANCELLED', respondedAt: now },
      });

      await tx.bookingStatusHistory.create({
        data: {
          bookingId: session.bookingId,
          sessionId: session.id,
          fromStatus: session.status as SessionStatus,
          toStatus: 'IN_PROGRESS',
          actorType: 'INSTRUCTOR',
          actorId: instructorId,
          reason: params.reason,
          remark: params.remark ?? null,
        },
      });

      return { checkIn, lateMinutes };
    });
  }
}
