import {
  BadRequestException,
  ConflictException,
  Injectable,
} from '@nestjs/common';
import { AdminRoleReadService } from './admin-role-read.service';
import { AdminRoleRepository } from './admin-role.repository';
import { SUPER_ADMIN_SLUG, type AdminActor } from './admin-user.support';
import { RoleAccessService } from './role-access.service';
import { AuditService } from '../audit/audit.service';
import { ErrorCode } from '../../common/errors/error-codes';
import type { SetRolePermissionsDto } from './dto/admin-role.dto';

/** Which permissions a role holds. */
@Injectable()
export class AdminRolePermissionService {
  constructor(
    private readonly repo: AdminRoleRepository,
    private readonly reads: AdminRoleReadService,
    private readonly access: RoleAccessService,
    private readonly audit: AuditService,
  ) {}

  async assertPermissionsExist(ids: string[]) {
    if (!ids.length) return;
    const unique = [...new Set(ids)];
    const found = await this.repo.countPermissionsByIds(unique);
    if (found !== unique.length) {
      throw new BadRequestException({
        code: ErrorCode.VALIDATION_FAILED,
        message: 'One or more permission ids do not exist',
      });
    }
  }

  /**
   * Replaces a role's permissions. Allowed on built-in roles — the spec's
   * role-to-module mapping is a starting point ops is expected to tune — but
   * not on super-admin, which is the recovery path if a permission edit goes
   * wrong.
   */
  async setRolePermissions(
    id: string,
    dto: SetRolePermissionsDto,
    actor: AdminActor,
  ) {
    const before = await this.reads.getRole(id);

    if (before.slug === SUPER_ADMIN_SLUG) {
      throw new ConflictException({
        code: ErrorCode.ROLE_IS_SYSTEM,
        message:
          'Super Admin keeps every permission — it is the way back in if another role is mis-configured.',
      });
    }

    await this.assertPermissionsExist(dto.permissionIds);
    // Only what is added or taken away: a permission already there may stay.
    const had = before.rolePermissions.map((rp) => rp.permissionId);
    await this.access.assertMayGrant(
      actor.adminUserId,
      dto.permissionIds.filter((permissionId) => !had.includes(permissionId)),
    );
    await this.access.assertMayTake(
      actor.adminUserId,
      had.filter((permissionId) => !dto.permissionIds.includes(permissionId)),
    );
    const role = await this.repo.setRolePermissions(id, dto.permissionIds);

    await this.audit.record({
      adminUserId: actor.adminUserId,
      action: 'role.permissions_set',
      entityType: 'Role',
      entityId: id,
      before: {
        permissions: before.rolePermissions.map(
          (rp) => `${rp.permission.module}:${rp.permission.action}`,
        ),
      },
      after: {
        permissions: role.rolePermissions.map(
          (rp) => `${rp.permission.module}:${rp.permission.action}`,
        ),
      },
      ipAddress: actor.ipAddress,
      requestId: actor.requestId,
    });

    return this.reads.getRole(id);
  }
}
