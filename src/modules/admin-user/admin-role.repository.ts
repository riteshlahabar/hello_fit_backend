import { Injectable } from '@nestjs/common';
import { addOrRestore, oneAtATime } from '../../prisma/add-or-restore';
import { PrismaService } from '../../prisma/prisma.service';
import type { Prisma, Role } from '../../generated/prisma/client';
import {
  findHolder,
  freeFromDeleted,
  replacePermissions,
  ROLE_NAMES,
} from './admin-role-names';

interface NewRole {
  name: string;
  slug: string;
  description: string | null;
}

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

  /**
   * Adds a role with exactly these permissions. A deleted role that still
   * holds the name or slug comes back instead, without its old permissions.
   * Null when a live role has either.
   */
  addRole(values: NewRole, permissionIds: string[]) {
    return addOrRestore<Role>(this.prisma, ROLE_NAMES, {
      find: (tx) => findHolder(tx, values.name, values.slug),
      restore: async (tx, id) => {
        await freeFromDeleted(tx, values, id);
        await replacePermissions(tx, id, permissionIds);
        return tx.role.update({
          where: { id },
          data: { ...values, deletedAt: null },
        });
      },
      create: async (tx) => {
        const role = await tx.role.create({ data: values });
        await replacePermissions(tx, role.id, permissionIds);
        return role;
      },
    });
  }

  updateRole(id: string, data: Prisma.RoleUpdateInput) {
    return this.prisma.role.update({ where: { id }, data });
  }

  /** As `updateRole`, with a new name. Null when a live role has that name. */
  renameRole(
    id: string,
    data: { name: string; description?: string | null },
  ): Promise<Role | null> {
    return oneAtATime(this.prisma, ROLE_NAMES, async (tx) => {
      const taken = await tx.role.findFirst({
        where: { name: data.name, id: { not: id }, deletedAt: null },
      });
      if (taken) return null;
      await freeFromDeleted(tx, { name: data.name }, id);
      return tx.role.update({ where: { id }, data });
    });
  }

  countAdminsWithRole(roleId: string) {
    return this.prisma.adminUser.count({
      where: { roleId, deletedAt: null },
    });
  }

  /** Replaces a role's permissions in one transaction. */
  async setRolePermissions(roleId: string, permissionIds: string[]) {
    return this.prisma.$transaction(async (tx) => {
      await replacePermissions(tx, roleId, permissionIds);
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
