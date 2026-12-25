import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { OFFERABLE } from './offerable-status';

/** The two assignment lists: a teacher's open offers and the admin queue. */
@Injectable()
export class AssignmentRepository {
  constructor(private readonly prisma: PrismaService) {}

  /** Offers waiting on this teacher, newest first (Requests tab). */
  async listOffersForInstructor(instructorId: string) {
    return this.prisma.assignment.findMany({
      where: { instructorId, response: 'PENDING' },
      orderBy: { offeredAt: 'desc' },
      select: {
        id: true,
        offeredAt: true,
        expiresAt: true,
        mode: true,
        session: {
          select: {
            id: true,
            sessionDate: true,
            fromMinute: true,
            toMinute: true,
            durationMin: true,
            sessionValue: true,
            service: { select: { name: true } },
            // Area only, not the full address: the customer's exact location
            // and phone stay hidden until the offer is accepted (spec 10.1).
            address: {
              select: {
                area: { select: { name: true } },
                city: { select: { name: true } },
              },
            },
            booking: {
              select: {
                customer: { select: { trustBand: true } },
              },
            },
          },
        },
      },
    });
  }

  /**
   * The admin assignment queue: sessions that are paid but have no teacher
   * (spec 5.4).
   */
  async listAssignmentQueue() {
    return this.prisma.bookingSession.findMany({
      where: {
        deletedAt: null,
        instructorId: null,
        status: { in: [...OFFERABLE] },
      },
      orderBy: [{ sessionDate: 'asc' }, { fromMinute: 'asc' }],
      select: {
        id: true,
        sessionDate: true,
        fromMinute: true,
        toMinute: true,
        status: true,
        service: { select: { name: true } },
        booking: { select: { code: true } },
        address: {
          select: {
            pincode: true,
            area: { select: { name: true } },
          },
        },
        assignments: {
          orderBy: { offeredAt: 'desc' },
          select: {
            instructorId: true,
            response: true,
            declineReason: true,
            offeredAt: true,
          },
        },
      },
    });
  }
}
