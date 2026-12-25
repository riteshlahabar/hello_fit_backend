import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { calendarWeekday } from '../../common/dates/calendar';

/** The session row, with what matching reads off its address and booking. */
export type SessionForMatching = NonNullable<
  Awaited<ReturnType<SessionMatchingRepository['findSession']>>
>;

/**
 * The reads behind matching. Prisma only: `SessionMatchingService` turns the
 * rows into candidates and the pure calculator ranks them.
 */
@Injectable()
export class SessionMatchingRepository {
  constructor(private readonly prisma: PrismaService) {}

  findSession(sessionId: string) {
    return this.prisma.bookingSession.findFirst({
      where: { id: sessionId, deletedAt: null },
      include: {
        address: { select: { areaId: true, lat: true, lng: true } },
        booking: {
          select: {
            customerId: true,
            preferences: true,
            service: { select: { id: true, categoryId: true } },
          },
        },
      },
    });
  }

  /** Every teacher not yet asked, with the facts the hard filters test. */
  findInstructors(session: SessionForMatching, excludeInstructorIds: string[]) {
    return this.prisma.instructorProfile.findMany({
      where: {
        deletedAt: null,
        ...(excludeInstructorIds.length
          ? { id: { notIn: excludeInstructorIds } }
          : {}),
      },
      select: {
        id: true,
        status: true,
        kycStatus: true,
        gender: true,
        languages: true,
        ratingAvg: true,
        ratingCount: true,
        reliabilityScore: true,
        travelRadiusKm: true,
        dailySessionCap: true,
        sessionGapMin: true,
        homeBaseLat: true,
        homeBaseLng: true,
        instructorServices: {
          where: { serviceId: session.serviceId, isActive: true, deletedAt: null },
          select: { id: true },
        },
        instructorServiceAreas: session.address.areaId
          ? { where: { areaId: session.address.areaId }, select: { id: true } }
          : { select: { id: true }, take: 0 },
        availabilityRules: {
          where: {
            isActive: true,
            deletedAt: null,
            weekday: calendarWeekday(session.sessionDate),
            effectiveFrom: { lte: session.sessionDate },
            OR: [
              { effectiveTo: null },
              { effectiveTo: { gte: session.sessionDate } },
            ],
          },
          select: { startMinute: true, endMinute: true },
        },
        leaves: {
          where: {
            status: 'APPROVED',
            fromDate: { lte: session.sessionDate },
            toDate: { gte: session.sessionDate },
          },
          select: { id: true },
        },
        bookingSessions: {
          where: {
            sessionDate: session.sessionDate,
            deletedAt: null,
            id: { not: session.id },
            status: {
              in: ['CONFIRMED', 'ASSIGNED', 'EN_ROUTE', 'IN_PROGRESS', 'COMPLETED'],
            },
          },
          select: { fromMinute: true, toMinute: true },
        },
      },
    });
  }

  /**
   * How many sessions each candidate has already taught this customer,
   * for the continuity component.
   */
  countCompletedByInstructor(customerId: string) {
    return this.prisma.bookingSession.groupBy({
      by: ['instructorId'],
      where: {
        status: 'COMPLETED',
        deletedAt: null,
        booking: { customerId },
        instructorId: { not: null },
      },
      _count: { _all: true },
    });
  }

  findInstructorCards(instructorIds: string[]) {
    return this.prisma.instructorProfile.findMany({
      where: { id: { in: instructorIds } },
      select: { id: true, name: true, ratingAvg: true, photoUrl: true },
    });
  }
}
