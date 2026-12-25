import {
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { ErrorCode } from '../../common/errors/error-codes';
import { AssignmentNotifications } from './assignment.notifications';
import { OfferCascadeService } from './offer-cascade.service';

/** A teacher saying no: on to the next match, or back to ops. */
@Injectable()
export class OfferDeclineService {
  // Still the context these lines were always logged under.
  private readonly logger = new Logger('AssignmentService');

  constructor(
    private readonly prisma: PrismaService,
    private readonly offers: OfferCascadeService,
    private readonly notifier: AssignmentNotifications,
  ) {}

  /**
   * Teacher declines. A reason is mandatory because it feeds the reliability
   * score (spec 6.3), and the session immediately cascades to the next match.
   *
   * **Except a `DIRECT` request** (§4.7): the customer picked this provider,
   * so there is no next match to fall to. The teacher is detached and the
   * session goes to `REASSIGNMENT_NEEDED`, where ops or the customer chooses
   * again — the platform never swaps in a different provider on its own.
   */
  async decline(instructorId: string, offerId: string, reason: string) {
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

    await this.prisma.assignment.update({
      where: { id: offerId },
      data: {
        response: 'DECLINED',
        declineReason: reason,
        respondedAt: new Date(),
      },
    });

    if (offer.mode === 'DIRECT') {
      await this.releaseDirect(offer, instructorId, reason);
      return { declined: true, cascaded: false };
    }

    await this.offers.cascade(offer.sessionId);

    return { declined: true, cascaded: true };
  }

  /**
   * Detaches the provider a customer picked and parks the session for ops.
   * `cascade` is not called: see [decline].
   */
  private async releaseDirect(
    offer: { sessionId: string; session: { bookingId: string; status: string } },
    instructorId: string,
    reason: string,
  ) {
    await this.prisma.$transaction(async (tx) => {
      await tx.bookingSession.update({
        where: { id: offer.sessionId },
        data: { instructorId: null, status: 'REASSIGNMENT_NEEDED' },
      });

      await tx.bookingStatusHistory.create({
        data: {
          bookingId: offer.session.bookingId,
          sessionId: offer.sessionId,
          fromStatus: offer.session.status as 'CONFIRMED',
          toStatus: 'REASSIGNMENT_NEEDED',
          actorType: 'INSTRUCTOR',
          actorId: instructorId,
          reason: `Request rejected: ${reason}`,
        },
      });
    });

    this.logger.warn(
      `Session ${offer.sessionId}: direct request rejected by ${instructorId}, left for admin`,
    );

    // Read after the detach, so the name comes from the provider row rather
    // than the session — which no longer has one.
    const instructor = await this.prisma.instructorProfile.findUnique({
      where: { id: instructorId },
      select: { name: true },
    });

    await this.notifier.requestRejected(
      offer.sessionId,
      instructor?.name ?? 'The provider',
    );
  }
}
