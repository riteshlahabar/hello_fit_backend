import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import type { Prisma } from '../../generated/prisma/client';

/** Base row first, then the order the provider added them. */
const ORDER: Prisma.InstructorServiceLocationOrderByWithRelationInput[] = [
  { isBase: 'desc' },
  { preferenceOrder: 'asc' },
  { createdAt: 'asc' },
];

/**
 * Prisma for `instructor_service_locations` and nothing else — no rules, no
 * Google, no view mapping (`state/backend-conventions.md`).
 */
@Injectable()
export class InstructorServiceLocationRepository {
  constructor(private readonly prisma: PrismaService) {}

  listForInstructor(instructorId: string) {
    return this.prisma.instructorServiceLocation.findMany({
      where: { instructorId, deletedAt: null },
      orderBy: ORDER,
    });
  }

  countForInstructor(instructorId: string) {
    return this.prisma.instructorServiceLocation.count({
      where: { instructorId, deletedAt: null },
    });
  }

  findOwn(instructorId: string, id: string) {
    return this.prisma.instructorServiceLocation.findFirst({
      where: { id, instructorId, deletedAt: null },
    });
  }

  /**
   * Upsert on `(instructorId, placeId)`, so re-picking the same suggestion
   * refreshes the row rather than listing the area twice. A soft-deleted row
   * for the same place is revived by the same call — the unique index does not
   * care that it was deleted.
   */
  upsertByPlace(
    instructorId: string,
    placeId: string,
    data: Prisma.InstructorServiceLocationUncheckedCreateInput,
  ) {
    const { instructorId: _i, placeId: _p, ...fields } = data;
    return this.prisma.instructorServiceLocation.upsert({
      where: { instructorId_placeId: { instructorId, placeId } },
      create: data,
      update: { ...fields, deletedAt: null },
    });
  }

  softDelete(id: string) {
    return this.prisma.instructorServiceLocation.update({
      where: { id },
      data: { deletedAt: new Date(), isBase: false },
    });
  }

  /**
   * Makes exactly one row the base. Both statements run in one transaction so
   * there is never a moment with two bases or none — the travel radius is
   * measured from this row, and the mirrored coordinate on the profile is what
   * distance ranking reads.
   */
  async setBase(instructorId: string, id: string, lat: Prisma.Decimal | number, lng: Prisma.Decimal | number) {
    await this.prisma.$transaction([
      this.prisma.instructorServiceLocation.updateMany({
        where: { instructorId, isBase: true },
        data: { isBase: false },
      }),
      this.prisma.instructorServiceLocation.update({
        where: { id },
        data: { isBase: true },
      }),
      this.prisma.instructorProfile.update({
        where: { id: instructorId },
        data: { homeBaseLat: lat, homeBaseLng: lng },
      }),
    ]);
  }

  /** The next row in display order, used when the base is removed. */
  findSuccessor(instructorId: string, excludeId: string) {
    return this.prisma.instructorServiceLocation.findFirst({
      where: { instructorId, deletedAt: null, id: { not: excludeId } },
      orderBy: ORDER,
    });
  }

  /**
   * Best-effort link to the admin-owned master, matched on PIN code first and
   * then on the locality name within an active area. Null when admin has not
   * seeded the area yet — which is exactly when customer search will not find
   * this provider there (`state/open-points.md`).
   */
  async findMasterAreaId(
    pincode: string | null,
    area: string | null,
  ): Promise<string | null> {
    if (pincode) {
      const byPin = await this.prisma.pincode.findFirst({
        where: {
          code: pincode,
          isActive: true,
          deletedAt: null,
          area: { isActive: true, deletedAt: null },
        },
        select: { areaId: true },
      });
      if (byPin) return byPin.areaId;
    }

    if (area) {
      const byName = await this.prisma.serviceArea.findFirst({
        where: {
          name: { equals: area, mode: 'insensitive' },
          isActive: true,
          deletedAt: null,
        },
        select: { id: true },
      });
      if (byName) return byName.id;
    }

    return null;
  }
}
