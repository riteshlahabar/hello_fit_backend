import { Injectable } from '@nestjs/common';
import { oneAtATime } from '../../prisma/add-or-restore';
import { PrismaService } from '../../prisma/prisma.service';
import type { Prisma } from '../../generated/prisma/client';
import type { UserStatus } from '../../generated/prisma/enums';

/**
 * Prisma access for admin users.
 *
 * `passwordHash` and `twoFactorSecret` are never in a select used by a
 * response path — `SAFE_SELECT` is what every read goes through. The one
 * exception is `findForPasswordCheck`, which exists solely to compare a hash.
 */
const SAFE_SELECT = {
  id: true,
  email: true,
  name: true,
  mobile: true,
  status: true,
  roleId: true,
  branchId: true,
  twoFactorEnabled: true,
  lastLoginAt: true,
  createdAt: true,
  updatedAt: true,
  deletedAt: true,
  role: { select: { id: true, name: true, slug: true, isSystem: true } },
  branch: { select: { id: true, name: true } },
  createdBy: { select: { id: true, name: true, email: true } },
} satisfies Prisma.AdminUserSelect;

type Tx = Prisma.TransactionClient;

@Injectable()
export class AdminUserRepository {
  constructor(private readonly prisma: PrismaService) {}

  async list(filter: {
    skip: number;
    take: number;
    q?: string;
    roleId?: string;
    branchId?: string;
    status?: UserStatus;
    includeDeleted?: boolean;
  }) {
    const where: Prisma.AdminUserWhereInput = {
      ...(filter.includeDeleted ? {} : { deletedAt: null }),
      ...(filter.roleId ? { roleId: filter.roleId } : {}),
      ...(filter.branchId ? { branchId: filter.branchId } : {}),
      ...(filter.status ? { status: filter.status } : {}),
      ...(filter.q
        ? {
            OR: [
              { name: { contains: filter.q, mode: 'insensitive' as const } },
              { email: { contains: filter.q, mode: 'insensitive' as const } },
            ],
          }
        : {}),
    };

    const [rows, total] = await this.prisma.$transaction([
      this.prisma.adminUser.findMany({
        where,
        orderBy: [{ name: 'asc' }],
        skip: filter.skip,
        take: filter.take,
        select: SAFE_SELECT,
      }),
      this.prisma.adminUser.count({ where }),
    ]);

    return { rows, total };
  }

  find(id: string, includeDeleted = false, db: Tx = this.prisma) {
    return db.adminUser.findFirst({
      where: { id, ...(includeDeleted ? {} : { deletedAt: null }) },
      select: SAFE_SELECT,
    });
  }

  findByEmail(email: string) {
    return this.prisma.adminUser.findFirst({
      where: { email },
      select: { id: true, email: true, deletedAt: true },
    });
  }

  /** The only read that returns the hash. Used by the change-own-password flow. */
  findForPasswordCheck(id: string) {
    return this.prisma.adminUser.findFirst({
      where: { id, deletedAt: null },
      select: { id: true, passwordHash: true, status: true },
    });
  }

  create(data: Prisma.AdminUserCreateInput) {
    return this.prisma.adminUser.create({ data, select: SAFE_SELECT });
  }

  update(id: string, data: Prisma.AdminUserUpdateInput, db: Tx = this.prisma) {
    return db.adminUser.update({
      where: { id },
      data,
      select: SAFE_SELECT,
    });
  }

  /**
   * Active super admins, optionally excluding one. Guards the "do not lock
   * everyone out" rule on delete, suspend and role change, and means something
   * only inside `whileSuperAdminsStay`.
   */
  countActiveSuperAdmins(excludeId: string | undefined, db: Tx) {
    return db.adminUser.count({
      where: {
        deletedAt: null,
        status: 'ACTIVE',
        role: { slug: 'super-admin' },
        ...(excludeId ? { id: { not: excludeId } } : {}),
      },
    });
  }

  /** Runs `body` while no other request can take a super admin away. */
  whileSuperAdminsStay<R>(body: (tx: Tx) => Promise<R>): Promise<R> {
    return oneAtATime(this.prisma, 'super-admins', body);
  }

  /** Revokes every refresh token for an admin being suspended or removed. */
  revokeRefreshTokens(adminUserId: string) {
    return this.prisma.refreshToken.updateMany({
      where: { adminUserId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }

  findBranch(id: string) {
    return this.prisma.branch.findFirst({
      where: { id, deletedAt: null },
      select: { id: true, name: true, isActive: true },
    });
  }
}
