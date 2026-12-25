import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import type { Prisma } from '../../generated/prisma/client';

/** Prisma access for roles and permissions. */
@Injectable()
export class AdminRoleRepository {
  constructor(private readonly prisma: PrismaService) {}

  // ------------------------------------------------------------------ roles

  listRoles() {
    return this.prisma.role.findMany({
      where: { deletedAt: null },
      orderBy: [{ name: 'asc' }],
      include: {
        _count: { select: { adminUsers: true, rolePermissions: true } },
      },
    });
  }

  findRole(id: string) {
    return this.prisma.role.findFirst({
      where: { id, deletedAt: null },
      include: {
        rolePermissions: { include: { permission: true } },
        _count: { select: { adminUsers: true } },
      },
    });
  }

  findRoleByNameOrSlug(name: string, slug: string) {
    return this.prisma.role.findFirst({
      where: { OR: [{ name }, { slug }], deletedAt: null },
    });
  }

  createRole(data: Prisma.RoleCreateInput) {
    return this.prisma.role.create({ data });
  }

  updateRole(id: string, data: Prisma.RoleUpdateInput) {
    return this.prisma.role.update({ where: { id }, data });
  }

  countAdminsWithRole(roleId: string) {
    return this.prisma.adminUser.count({
      where: { roleId, deletedAt: null },
    });
  }

  /**
   * Replaces a role's permissions in one transaction. Delete-then-insert
   * rather than a diff: the set is small, and a half-applied diff would leave
   * a role with permissions nobody chose.
   */
  async setRolePermissions(roleId: string, permissionIds: string[]) {
    return this.prisma.$transaction(async (tx) => {
      await tx.rolePermission.deleteMany({ where: { roleId } });
      if (permissionIds.length) {
        await tx.rolePermission.createMany({
          data: permissionIds.map((permissionId) => ({ roleId, permissionId })),
          skipDuplicates: true,
        });
      }
      return tx.role.findUniqueOrThrow({
        where: { id: roleId },
        include: { rolePermissions: { include: { permission: true } } },
      });
    });
  }

  // ------------------------------------------------------------ permissions

  listPermissions() {
    return this.prisma.permission.findMany({
      orderBy: [{ module: 'asc' }, { action: 'asc' }],
    });
  }

  countPermissionsByIds(ids: string[]) {
    return this.prisma.permission.count({ where: { id: { in: ids } } });
  }
}
