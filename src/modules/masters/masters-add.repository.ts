import { Injectable } from '@nestjs/common';
import type { Prisma } from '../../generated/prisma/client';
import { addOrRestore, oneAtATime } from '../../prisma/add-or-restore';
import { PrismaService } from '../../prisma/prisma.service';

/** A live row first, then the one deleted last. */
const LIVE_FIRST = { deletedAt: { sort: 'desc', nulls: 'first' } } as const;
const BACK = { deletedAt: null };

type CityValues = Pick<
  Prisma.CityUncheckedCreateInput,
  'isActive' | 'launchDate'
>;
type AreaValues = CityValues & { branchId: string | null };
type BranchValues = {
  address: string | null;
  managerId: string | null;
  isActive: boolean;
};

/**
 * Adding a master whose name or code a deleted row still holds: that row comes
 * back with the new values, and nothing that used to hang under it does.
 */
@Injectable()
export class MastersAddRepository {
  constructor(private readonly prisma: PrismaService) {}

  addCity(name: string, state: string | null, values: CityValues) {
    return addOrRestore(this.prisma, `city:${name}`, {
      find: (tx) =>
        tx.city.findFirst({ where: { name, state }, orderBy: LIVE_FIRST }),
      restore: (tx, id) =>
        tx.city.update({ where: { id }, data: { ...values, ...BACK } }),
      create: (tx) => tx.city.create({ data: { name, state, ...values } }),
    });
  }

  addArea(cityId: string, name: string, values: AreaValues) {
    return addOrRestore(this.prisma, `area:${cityId}:${name}`, {
      find: (tx) =>
        tx.serviceArea.findFirst({
          where: { cityId, name },
          orderBy: LIVE_FIRST,
        }),
      restore: async (tx, id) => {
        // An area could once be retired with its pincodes still switched on.
        // They must not start serving customers again by themselves.
        await tx.pincode.updateMany({
          where: { areaId: id, deletedAt: null },
          data: { isActive: false, deletedAt: new Date() },
        });
        return tx.serviceArea.update({
          where: { id },
          data: { ...values, ...BACK },
        });
      },
      create: (tx) =>
        tx.serviceArea.create({ data: { cityId, name, ...values } }),
    });
  }

  addBranch(cityId: string, name: string, values: BranchValues) {
    return addOrRestore(this.prisma, `branch:${cityId}:${name}`, {
      find: (tx) =>
        tx.branch.findFirst({ where: { cityId, name }, orderBy: LIVE_FIRST }),
      restore: (tx, id) =>
        tx.branch.update({ where: { id }, data: { ...values, ...BACK } }),
      create: (tx) => tx.branch.create({ data: { cityId, name, ...values } }),
    });
  }

  addPincode(areaId: string, code: string, isActive: boolean) {
    return addOrRestore(this.prisma, `pincodes:${areaId}`, {
      find: (tx) =>
        tx.pincode.findFirst({ where: { areaId, code }, orderBy: LIVE_FIRST }),
      restore: (tx, id) =>
        tx.pincode.update({ where: { id }, data: { isActive, ...BACK } }),
      create: (tx) => tx.pincode.create({ data: { areaId, code, isActive } }),
    });
  }

  /**
   * Maps every code that is not already mapped, and returns only those: the
   * removed ones brought back plus the new ones.
   */
  addPincodes(areaId: string, codes: string[]): Promise<string[]> {
    return oneAtATime(this.prisma, `pincodes:${areaId}`, async (tx) => {
      const back = await tx.pincode.updateManyAndReturn({
        where: { areaId, code: { in: codes }, deletedAt: { not: null } },
        data: { isActive: true, ...BACK },
        select: { code: true },
      });
      const added = await tx.pincode.createManyAndReturn({
        data: codes.map((code) => ({ areaId, code })),
        skipDuplicates: true,
        select: { code: true },
      });
      return [...back, ...added].map((row) => row.code);
    });
  }

  /**
   * Moves a mapping onto a code and area that a removed row still holds: that
   * row comes back and this one becomes the removed one. No table points at a
   * pincode row, so nothing notices the new id. Null when nothing holds it.
   */
  swapPincode(id: string, areaId: string, code: string, isActive: boolean) {
    return oneAtATime(this.prisma, `pincodes:${areaId}`, async (tx) => {
      const held = await tx.pincode.findFirst({
        where: { areaId, code, deletedAt: { not: null } },
      });
      if (!held) return null;
      const { count } = await tx.pincode.updateMany({
        where: { id, deletedAt: null },
        data: { isActive: false, deletedAt: new Date() },
      });
      if (count === 0) return null;
      return tx.pincode.update({
        where: { id: held.id },
        data: { isActive, ...BACK },
      });
    });
  }
}
