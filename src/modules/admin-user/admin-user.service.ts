import { Injectable } from '@nestjs/common';
import { AdminRolePermissionService } from './admin-role-permission.service';
import { AdminRoleReadService } from './admin-role-read.service';
import { AdminRoleService } from './admin-role.service';
import { AdminUserAccountService } from './admin-user-account.service';
import { AdminUserPasswordService } from './admin-user-password.service';
import { AdminUserReadService } from './admin-user-read.service';
import { AdminUserStatusService } from './admin-user-status.service';
import type { AdminActor } from './admin-user.support';
import type {
  CreateRoleDto,
  SetRolePermissionsDto,
  UpdateRoleDto,
} from './dto/admin-role.dto';
import type {
  ChangeAdminStatusDto,
  ChangeOwnPasswordDto,
  CreateAdminUserDto,
  ListAdminUsersQueryDto,
  ResetAdminPasswordDto,
  UpdateAdminUserDto,
} from './dto/admin-user.dto';

export type { AdminActor } from './admin-user.support';

/**
 * Admin accounts, roles and permissions (spec 5.8).
 *
 * This closes the gap that made the panel unusable beyond the seeded account:
 * there was no way to create an `AdminUser`, so every admin shared one login
 * and the audit trail could not attribute anything to a person.
 *
 * Five rules the whole module is built around:
 *
 * 1. **Nobody can lock everybody out.** Deleting, suspending or demoting the
 *    last active super admin is refused.
 * 2. **No self-harm.** An admin cannot suspend, delete or change the role of
 *    their own account — that is for a colleague to do, and it stops a
 *    mis-click ending someone's session permanently.
 * 3. **Losing access revokes sessions.** Suspend or delete also revokes every
 *    refresh token, otherwise a 15-minute access token keeps working and a
 *    valid refresh token keeps renewing it.
 * 4. **Password hashes never leave the repository.** Every read goes through a
 *    select that omits `passwordHash` and `twoFactorSecret`.
 * 5. **Nobody gives or manages a role stronger than their own**, and a super
 *    admin is managed by a super admin only — `role-access.service.ts`.
 */
@Injectable()
export class AdminUserService {
  constructor(
    private readonly reads: AdminUserReadService,
    private readonly accounts: AdminUserAccountService,
    private readonly statuses: AdminUserStatusService,
    private readonly passwords: AdminUserPasswordService,
    private readonly roleReads: AdminRoleReadService,
    private readonly roles: AdminRoleService,
    private readonly rolePermissions: AdminRolePermissionService,
  ) {}

  // =========================================================================
  // Admin users
  // =========================================================================

  list(query: ListAdminUsersQueryDto) {
    return this.reads.list(query);
  }

  get(id: string) {
    return this.reads.get(id);
  }

  create(dto: CreateAdminUserDto, actor: AdminActor) {
    return this.accounts.create(dto, actor);
  }

  update(id: string, dto: UpdateAdminUserDto, actor: AdminActor) {
    return this.accounts.update(id, dto, actor);
  }

  changeStatus(id: string, dto: ChangeAdminStatusDto, actor: AdminActor) {
    return this.statuses.changeStatus(id, dto, actor);
  }

  remove(id: string, actor: AdminActor) {
    return this.statuses.remove(id, actor);
  }

  resetPassword(id: string, dto: ResetAdminPasswordDto, actor: AdminActor) {
    return this.passwords.resetPassword(id, dto, actor);
  }

  changeOwnPassword(dto: ChangeOwnPasswordDto, actor: AdminActor) {
    return this.passwords.changeOwnPassword(dto, actor);
  }

  // =========================================================================
  // Roles and permissions
  // =========================================================================

  listRoles(callerId: string) {
    return this.roleReads.listRoles(callerId);
  }

  getRole(id: string) {
    return this.roleReads.getRole(id);
  }

  listPermissions(callerId: string) {
    return this.roleReads.listPermissions(callerId);
  }

  createRole(dto: CreateRoleDto, actor: AdminActor) {
    return this.roles.createRole(dto, actor);
  }

  updateRole(id: string, dto: UpdateRoleDto, actor: AdminActor) {
    return this.roles.updateRole(id, dto, actor);
  }

  setRolePermissions(
    id: string,
    dto: SetRolePermissionsDto,
    actor: AdminActor,
  ) {
    return this.rolePermissions.setRolePermissions(id, dto, actor);
  }

  deleteRole(id: string, actor: AdminActor) {
    return this.roles.deleteRole(id, actor);
  }
}
