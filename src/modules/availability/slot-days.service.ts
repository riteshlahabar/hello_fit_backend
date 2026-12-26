import { Injectable, NotFoundException } from '@nestjs/common';
import { ErrorCode } from '../../common/errors/error-codes';
import type { Prisma } from '../../generated/prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { SettingsService } from '../settings/settings.service';
import { OCCUPYING_STATUSES } from './occupying-statuses';
import { teacherDays, type TeacherDays } from './slot-days';

export interface SlotDaysQuery {
  serviceId: string;
  addressId: string;
  /** Optional: restrict to one teacher, for "book this teacher" flows. */
  instructorId?: string;
  from: Date;
  to: Date;
  /**
   * The final check of a booking already chosen: the minutes spent paying
   * must not push a slot under the lead time it cleared when it was offered.
   */
  ignoreLeadTime?: boolean;
}

/**
 * Every eligible teacher's free slots over a range of days, read in one round
 * trip. The slot grid, the open dates and the booking's own check all ask
 * here, so a date offered is a date that can be booked.
 */
@Injectable()
export class SlotDaysService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly settings: SettingsService,
  ) {}

  /** `db` is the caller's transaction, when the answer decides a write in it. */
  async load(
    query: SlotDaysQuery,
    db: Prisma.TransactionClient = this.prisma,
  ): Promise<TeacherDays[]> {
    const saved = this.settings.get('scheduling');
    const policy = query.ignoreLeadTime
      ? { ...saved, minLeadTimeMinutes: 0 }
      : saved;

    const [service, address] = await Promise.all([
      db.service.findFirst({
        where: { id: query.serviceId, isActive: true, deletedAt: null },
        select: { id: true, durationMin: true },
      }),
      db.address.findFirst({
        where: { id: query.addressId, deletedAt: null },
        select: { id: true, areaId: true, cityId: true },
      }),
    ]);

    if (!service) throw notFound('Service not found');
    if (!address) throw notFound('Address not found');

    // Coverage is a policy switch, not a hard rule (client, 23-11-2026).
    // `scheduling.requireServiceArea` is **off** by default: nothing wrote
    // `instructor_service_areas`, so enforcing it emptied every slot grid.
    // On, an address outside every serviceable area is offered nothing —
    // the app's "coming soon, notify me" state (spec 3.1).
    if (policy.requireServiceArea && !address.areaId) return [];

    const days = { gte: query.from, lte: query.to };

    const [holidays, teachers] = await Promise.all([
      // A holiday that blocks booking closes the whole day for that city.
      db.holiday.findMany({
        where: {
          date: days,
          blocksBooking: true,
          OR: [{ cityId: null }, { cityId: address.cityId }],
        },
        select: { date: true },
      }),
      db.instructorProfile.findMany({
        where: {
          deletedAt: null,
          status: 'ACTIVE',
          kycStatus: 'VERIFIED',
          ...(query.instructorId ? { id: query.instructorId } : {}),
          instructorServices: {
            some: { serviceId: service.id, isActive: true, deletedAt: null },
          },
          ...(policy.requireServiceArea && address.areaId
            ? { instructorServiceAreas: { some: { areaId: address.areaId } } }
            : {}),
        },
        select: {
          dailySessionCap: true,
          sessionGapMin: true,
          availabilityRules: {
            where: {
              isActive: true,
              deletedAt: null,
              effectiveFrom: { lte: query.to },
              OR: [{ effectiveTo: null }, { effectiveTo: { gte: query.from } }],
            },
            select: {
              weekday: true,
              startMinute: true,
              endMinute: true,
              effectiveFrom: true,
              effectiveTo: true,
            },
          },
          availabilityOverrides: {
            where: { date: days },
            select: {
              date: true,
              startMinute: true,
              endMinute: true,
              isBlocked: true,
            },
          },
          leaves: {
            where: {
              status: 'APPROVED',
              fromDate: { lte: query.to },
              toDate: { gte: query.from },
            },
            select: { fromDate: true, toDate: true },
          },
          bookingSessions: {
            where: {
              sessionDate: days,
              status: { in: [...OCCUPYING_STATUSES] },
              deletedAt: null,
            },
            select: { sessionDate: true, fromMinute: true, toMinute: true },
          },
        },
      }),
    ]);

    const closed = holidays.map((row) => row.date);
    return teachers.map((rows) =>
      teacherDays(rows, service.durationMin, closed, policy),
    );
  }
}

const notFound = (message: string) =>
  new NotFoundException({ code: ErrorCode.NOT_FOUND, message });
