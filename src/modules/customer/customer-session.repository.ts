import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import type { SessionStatus } from '../../generated/prisma/enums';

/**
 * A session that has not yet run its course — booked, under way, or waiting on
 * a decision. Defined once: the address check and the customer check must not
 * drift apart on what "upcoming" means.
 */
const LIVE_SESSION_STATUSES: readonly SessionStatus[] = [
  'PENDING_PAYMENT',
  'CONFIRMED',
  'ASSIGNED',
  'EN_ROUTE',
  'IN_PROGRESS',
  'REASSIGNMENT_NEEDED',
  'RESCHEDULE_REQUESTED',
];

/** Counts of the sessions still on a customer's calendar. */
@Injectable()
export class CustomerSessionRepository {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Sessions still on this customer's calendar. Reported alongside a block or
   * a suspension: the flag stops the *next* booking, it does not clear the
   * ones already scheduled, and somebody has to decide about those.
   */
  countUpcomingSessionsForCustomer(customerId: string) {
    return this.prisma.bookingSession.count({
      where: {
        booking: { customerId },
        deletedAt: null,
        status: { in: [...LIVE_SESSION_STATUSES] },
      },
    });
  }

  /**
   * Sessions still ahead of us at this address. Deleting an address out from
   * under a scheduled session would leave the teacher with nowhere to go.
   */
  countUpcomingSessionsAtAddress(addressId: string) {
    return this.prisma.bookingSession.count({
      where: {
        addressId,
        deletedAt: null,
        status: { in: [...LIVE_SESSION_STATUSES] },
      },
    });
  }
}
