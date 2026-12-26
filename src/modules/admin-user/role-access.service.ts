import { ForbiddenException, Injectable } from '@nestjs/common';
import { ErrorCode } from '../../common/errors/error-codes';
import { SUPER_ADMIN_SLUG } from '../../common/guards/permissions.guard';
import { RoleAccessRepository } from './role-access.repository';
import { describePermissions, missingPermissions } from './role-access.rules';

interface RoleRef {
  id: string;
  name: string;
  slug: string;
}

/**
 * Nobody gives, or takes over, more than they have themselves (24-12-2026).
 *
 * The `admins:*` permissions can be granted to any role. Without this a holder
 * could make an account with a stronger role, or reset the password of one,
 * and log in as it. A super admin may do all of it, and a super admin's
 * account is for another super admin only.
 */
@Injectable()
export class RoleAccessService {
  constructor(private readonly repo: RoleAccessRepository) {}

  /** Before giving `role` to an account. */
  async assertMayGive(callerId: string, role: RoleRef): Promise<void> {
    const missing = await this.missingFor(callerId, role);
    if (missing.length) {
      this.refuse(
        `You cannot give the role ${role.name}: it has permissions you do not have (${describePermissions(missing)}).`,
      );
    }
  }

  /** Before changing an account that has `role`. */
  async assertMayManage(callerId: string, role: RoleRef): Promise<void> {
    const missing = await this.missingFor(callerId, role);
    if (missing.length) {
      this.refuse(
        `You cannot change this account: its role ${role.name} has permissions you do not have (${describePermissions(missing)}).`,
      );
    }
  }

  /** Before renaming, describing or deleting `role` itself. */
  async assertMayChangeRole(callerId: string, role: RoleRef): Promise<void> {
    const missing = await this.missingFor(callerId, role);
    if (missing.length) {
      this.refuse(
        `You cannot change the role ${role.name}: it has permissions you do not have (${describePermissions(missing)}).`,
      );
    }
  }

  /** Before putting these permissions into a role. */
  assertMayGrant(callerId: string, permissionIds: string[]) {
    return this.assertHolds(callerId, permissionIds, 'give');
  }

  /** Before taking these permissions out of a role. */
  assertMayTake(callerId: string, permissionIds: string[]) {
    return this.assertHolds(callerId, permissionIds, 'take away');
  }

  /** `canGive` on each role: what the panel offers in its role list. */
  async markRoles<T extends RoleRef>(callerId: string, roles: T[]) {
    const caller = await this.repo.accessOf(callerId);
    const held = new Set(caller.permissions.map((p) => p.id));
    const byRole = await this.repo.permissionIdsByRole();

    return roles.map((role) => ({
      ...role,
      canGive:
        caller.isSuperAdmin ||
        (role.slug !== SUPER_ADMIN_SLUG &&
          (byRole.get(role.id) ?? []).every((id) => held.has(id))),
    }));
  }

  /** `canGive` on each permission: what the panel lets the caller tick. */
  async markPermissions<T extends { id: string }>(callerId: string, rows: T[]) {
    const caller = await this.repo.accessOf(callerId);
    const held = new Set(caller.permissions.map((p) => p.id));
    return rows.map((row) => ({
      ...row,
      canGive: caller.isSuperAdmin || held.has(row.id),
    }));
  }

  private async assertHolds(
    callerId: string,
    permissionIds: string[],
    verb: string,
  ): Promise<void> {
    if (!permissionIds.length) return;
    const missing = missingPermissions(
      await this.repo.accessOf(callerId),
      await this.repo.permissionsByIds(permissionIds),
    );
    if (missing.length) {
      this.refuse(
        `You cannot ${verb} permissions you do not have: ${describePermissions(missing)}.`,
      );
    }
  }

  private async missingFor(callerId: string, role: RoleRef) {
    const caller = await this.repo.accessOf(callerId);
    if (caller.isSuperAdmin) return [];
    if (role.slug === SUPER_ADMIN_SLUG) {
      this.refuse('Only a super admin can manage a super admin');
    }
    return missingPermissions(caller, await this.repo.permissionsOf(role.id));
  }

  private refuse(message: string): never {
    throw new ForbiddenException({ code: ErrorCode.FORBIDDEN, message });
  }
}
