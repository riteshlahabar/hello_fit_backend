import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { QUEUED_TRANSACTION } from '../../prisma/advisory-lock';
import { PrismaService } from '../../prisma/prisma.service';
import { ErrorCode } from '../../common/errors/error-codes';
import { AvailabilityService } from '../availability/availability.service';
import { lockTrainerSlots } from '../availability/trainer-slot-lock';
import { AssignmentNotifications } from './assignment.notifications';

/** Ops placing a teacher by hand. */
@Injectable()
export class AdminAssignService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly availability: AvailabilityService,
    private readonly notifier: AssignmentNotifications,
  ) {}

  /**
   * Admin override — assign or reassign any teacher with a reason, notifying
   * both sides (spec 3.3). Bypasses the score but not the clash check: a
   * double-booked teacher is an operational failure, not a judgement call.
   */
  async adminAssign(params: {
    sessionId: string;
    instructorId: string;
    adminUserId: string;
    reason: string;
    /** Allow assigning over a clash, recorded on the assignment. */
    force?: boolean;
  }) {
    const session = await this.prisma.bookingSession.findFirst({
      where: { id: params.sessionId, deletedAt: null },
    });

    if (!session) {
      throw new NotFoundException({
        code: ErrorCode.NOT_FOUND,
        message: 'Session not found',
      });
    }

    const assignment = await this.prisma.$transaction(async (tx) => {
      // Forced or not: a customer booking this trainer now must see the result.
      await lockTrainerSlots(tx, params.instructorId);

      if (!params.force) {
        const free = await this.availability.isSlotStillFree(tx, {
          instructorId: params.instructorId,
          date: session.sessionDate,
          fromMinute: session.fromMinute,
          toMinute: session.toMinute,
          excludeSessionId: session.id,
        });

        if (!free) {
          throw new ConflictException({
            code: ErrorCode.DUPLICATE_RESOURCE,
            message:
              'That teacher is not available for this slot. Pass force to override.',
          });
        }
      }

      const created = await tx.assignment.create({
        data: {
          sessionId: params.sessionId,
          instructorId: params.instructorId,
          mode: 'MANUAL',
          response: 'ACCEPTED',
          respondedAt: new Date(),
          assignedById: params.adminUserId,
          scoreSnapshot: { manual: true, forced: Boolean(params.force) },
        },
      });

      await tx.assignment.updateMany({
        where: {
          sessionId: params.sessionId,
          id: { not: created.id },
          response: 'PENDING',
        },
        data: { response: 'CANCELLED', respondedAt: new Date() },
      });

      await tx.bookingSession.update({
        where: { id: params.sessionId },
        data: { instructorId: params.instructorId, status: 'ASSIGNED' },
      });

      await tx.bookingStatusHistory.create({
        data: {
          bookingId: session.bookingId,
          sessionId: params.sessionId,
          fromStatus: session.status,
          toStatus: 'ASSIGNED',
          actorType: 'ADMIN',
          actorId: params.adminUserId,
          reason: params.reason,
          remark: params.force ? 'Forced over a clash' : null,
        },
      });

      return created;
    }, QUEUED_TRANSACTION);

    // Ops placing a teacher is the same news to the customer as a provider
    // accepting — spec 3.3 says notify both sides, and the event is one.
    await this.notifier.confirmed(params.sessionId);

    return assignment;
  }
}
