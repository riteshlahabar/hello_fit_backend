import { Injectable } from '@nestjs/common';
import { SUPER_ADMIN_SLUG } from '../../common/guards/permissions.guard';
import { PrismaService } from '../../prisma/prisma.service';
import type { PermissionRef, RoleAccess } from './role-access.rules';

const REF = { id: true, module: true, action: true } as const;
const IN_ORDER = [{ module: 'asc' }, { action: 'asc' }] as const;

/** The reads behind "you cannot give what you do not have". */
@Injectable()
export class RoleAccessRepository {
  constructor(private readonly prisma: PrismaService) {}

  async accessOf(adminUserId: string): Promise<RoleAccess> {
    const admin = await this.prisma.adminUser.findFirst({
      where: { id: adminUserId, deletedAt: null },
      select: { roleId: true, role: { select: { slug: true } } },
    });
    if (!admin) return { isSuperAdmin: false, permissions: [] };
    return {
      isSuperAdmin: admin.role.slug === SUPER_ADMIN_SLUG,
      permissions: await this.permissionsOf(admin.roleId),
    };
  }

  permissionsOf(roleId: string): Promise<PermissionRef[]> {
    return this.prisma.permission.findMany({
      where: { rolePermissions: { some: { roleId } } },
      orderBy: [...IN_ORDER],
      select: REF,
    });
  }

  permissionsByIds(ids: string[]): Promise<PermissionRef[]> {
    return this.prisma.permission.findMany({
      where: { id: { in: ids } },
      orderBy: [...IN_ORDER],
      select: REF,
    });
  }

  /** Every role's permission ids, for marking the role list. */
  async permissionIdsByRole(): Promise<Map<string, string[]>> {
    const rows = await this.prisma.rolePermission.findMany({
      select: { roleId: true, permissionId: true },
    });
    const byRole = new Map<string, string[]>();
    for (const { roleId, permissionId } of rows) {
      byRole.set(roleId, [...(byRole.get(roleId) ?? []), permissionId]);
    }
    return byRole;
  }
}
