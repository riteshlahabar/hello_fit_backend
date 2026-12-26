import {
  BadRequestException,
  ConflictException,
  Injectable,
} from '@nestjs/common';
import type { SessionStatus } from '../../generated/prisma/enums';
import { PrismaService } from '../../prisma/prisma.service';
import { ErrorCode } from '../../common/errors/error-codes';
import { calendarDayOf, todayCalendar } from '../../common/dates/calendar';
import { SessionOwnershipService } from './session-ownership.service';

/** The teacher's day around a session: timeline, travel, notes and duty. */
@Injectable()
export class SessionDayService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly ownership: SessionOwnershipService,
  ) {}

  /** Today's timeline for the teacher (spec 6.3, Today tab). */
  async todayForInstructor(instructorId: string, date?: Date) {
    const day = date ? calendarDayOf(date) : todayCalendar();

    return this.prisma.bookingSession.findMany({
      where: {
        instructorId,
        sessionDate: day,
        deletedAt: null,
        status: {
          in: ['ASSIGNED', 'EN_ROUTE', 'IN_PROGRESS', 'COMPLETED'],
        },
      },
      orderBy: { fromMinute: 'asc' },
      select: {
        id: true,
        sessionDate: true,
        fromMinute: true,
        toMinute: true,
        durationMin: true,
        status: true,
        sessionValue: true,
        notesByInstructor: true,
        service: { select: { name: true, instructions: true } },
        checkIn: {
          select: { checkInAt: true, checkOutAt: true, geoVerified: true },
        },
        address: {
          select: {
            line1: true,
            line2: true,
            landmark: true,
            pincode: true,
            accessNotes: true,
            lat: true,
            lng: true,
            area: { select: { name: true } },
          },
        },
        booking: {
          select: {
            code: true,
            customer: {
              select: {
                // First name only until the session starts; the full contact
                // route is the masked-calling service (spec 10.1).
                name: true,
                goal: true,
                healthNotes: true,
                trustBand: true,
              },
            },
          },
        },
      },
    });
  }

  /** Teacher taps "Start travel" — customer sees live status (spec 3.4). */
  async startTravel(instructorId: string, sessionId: string) {
    const session = await this.ownership.requireOwnSession(instructorId, sessionId);

    if (session.status !== 'ASSIGNED') {
      throw new BadRequestException({
        code: ErrorCode.VALIDATION_FAILED,
        message: `Cannot start travel from status ${session.status}`,
      });
    }

    return this.transition(session, 'EN_ROUTE', {
      actorType: 'INSTRUCTOR',
      actorId: instructorId,
      reason: 'Travel started',
    });
  }

  /** Teacher logs what was covered, during or after the session. */
  async saveNotes(instructorId: string, sessionId: string, notes: string) {
    await this.ownership.requireOwnSession(instructorId, sessionId);

    return this.prisma.bookingSession.update({
      where: { id: sessionId },
      data: { notesByInstructor: notes },
      select: { id: true, notesByInstructor: true },
    });
  }

  /** Duty toggle — controls whether new offers arrive (spec 6.3). */
  async setDutyStatus(instructorId: string, onDuty: boolean) {
    return this.prisma.instructorProfile.update({
      where: { id: instructorId },
      data: { dutyStatus: onDuty ? 'ON_DUTY' : 'OFF_DUTY' },
      select: { id: true, dutyStatus: true },
    });
  }

  private async transition(
    session: { id: string; bookingId: string; status: SessionStatus },
    to: 'EN_ROUTE',
    audit: { actorType: 'INSTRUCTOR'; actorId: string; reason: string },
  ) {
    return this.prisma.$transaction(async (tx) => {
      // Only from the status the caller checked, and only while it is still
      // this trainer's: a cancel or a reassignment that landed since stands.
      const claimed = await tx.bookingSession.updateMany({
        where: {
          id: session.id,
          status: session.status,
          instructorId: audit.actorId,
        },
        data: { status: to },
      });

      if (claimed.count === 0) {
        throw new ConflictException({
          code: ErrorCode.DUPLICATE_RESOURCE,
          message: 'This session has just been updated. Refresh and check it.',
        });
      }

      await tx.bookingStatusHistory.create({
        data: {
          bookingId: session.bookingId,
          sessionId: session.id,
          fromStatus: session.status,
          toStatus: to,
          actorType: audit.actorType,
          actorId: audit.actorId,
          reason: audit.reason,
        },
      });

      return { id: session.id, status: to };
    });
  }
}
