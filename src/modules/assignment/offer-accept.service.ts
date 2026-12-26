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

/** A teacher saying yes: the last clash check, then the session is theirs. */
@Injectable()
export class OfferAcceptService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly availability: AvailabilityService,
    private readonly notifier: AssignmentNotifications,
  ) {}

  /** Teacher accepts an offer (spec 6.3, Requests tab). */
  async accept(instructorId: string, offerId: string) {
    const offer = await this.prisma.assignment.findFirst({
      where: { id: offerId, instructorId },
      include: { session: true },
    });

    if (!offer) {
      throw new NotFoundException({
        code: ErrorCode.NOT_FOUND,
        message: 'Offer not found',
      });
    }

    if (offer.response !== 'PENDING') {
      throw new ConflictException({
        code: ErrorCode.DUPLICATE_RESOURCE,
        message: `This offer was already ${offer.response.toLowerCase()}`,
      });
    }

    if (offer.expiresAt && offer.expiresAt < new Date()) {
      throw new ConflictException({
        code: ErrorCode.VALIDATION_FAILED,
        message: 'This offer has expired',
      });
    }

    const accepted = await this.prisma.$transaction(async (tx) => {
      await lockTrainerSlots(tx, instructorId);

      // The teacher may have been assigned something else since the offer was
      // made, so the clash check runs again at the moment of acceptance.
      const free = await this.availability.isSlotStillFree(tx, {
        instructorId,
        date: offer.session.sessionDate,
        fromMinute: offer.session.fromMinute,
        toMinute: offer.session.toMinute,
        excludeSessionId: offer.sessionId,
      });

      if (!free) {
        throw new ConflictException({
          code: ErrorCode.DUPLICATE_RESOURCE,
          message: 'You now have a clashing session for this slot',
        });
      }

      const updated = await tx.assignment.update({
        where: { id: offerId },
        data: { response: 'ACCEPTED', respondedAt: new Date() },
      });

      await tx.bookingSession.update({
        where: { id: offer.sessionId },
        data: { instructorId, status: 'ASSIGNED' },
      });

      // Any other pending offer for this session is now moot.
      await tx.assignment.updateMany({
        where: {
          sessionId: offer.sessionId,
          id: { not: offerId },
          response: 'PENDING',
        },
        data: { response: 'CANCELLED', respondedAt: new Date() },
      });

      await tx.bookingStatusHistory.create({
        data: {
          bookingId: offer.session.bookingId,
          sessionId: offer.sessionId,
          fromStatus: offer.session.status,
          toStatus: 'ASSIGNED',
          actorType: 'INSTRUCTOR',
          actorId: instructorId,
          reason: 'Offer accepted',
        },
      });

      return updated;
    }, QUEUED_TRANSACTION);

    // §3.9: the customer is told a provider accepted. The session now carries
    // the teacher, so the emitter reads the name back off it.
    await this.notifier.confirmed(offer.sessionId);

    return accepted;
  }
}
