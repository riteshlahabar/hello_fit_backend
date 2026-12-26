import { ConflictException, Injectable } from '@nestjs/common';
import { AdminRolePermissionService } from './admin-role-permission.service';
import { AdminRoleReadService } from './admin-role-read.service';
import { AdminRoleRepository } from './admin-role.repository';
import type { AdminActor } from './admin-user.support';
import { RoleAccessService } from './role-access.service';
import { AuditService } from '../audit/audit.service';
import { ErrorCode } from '../../common/errors/error-codes';
import type { CreateRoleDto, UpdateRoleDto } from './dto/admin-role.dto';

/** Creating, editing and deleting a role. */
@Injectable()
export class AdminRoleService {
  constructor(
    private readonly repo: AdminRoleRepository,
    private readonly reads: AdminRoleReadService,
    private readonly permissions: AdminRolePermissionService,
    private readonly access: RoleAccessService,
    private readonly audit: AuditService,
  ) {}

  async createRole(dto: CreateRoleDto, actor: AdminActor) {
    const permissionIds = dto.permissionIds ?? [];
    await this.permissions.assertPermissionsExist(permissionIds);
    await this.access.assertMayGrant(actor.adminUserId, permissionIds);

    // isSystem stays false: only the seed creates built-in roles.
    const saved = await this.repo.addRole(
      {
        name: dto.name,
        slug: dto.slug,
        description: dto.description ?? null,
      },
      permissionIds,
    );
    if (!saved) alreadyExists('A role with that name or slug already exists');
    const role = saved.row;

    await this.audit.record({
      adminUserId: actor.adminUserId,
      action: saved.before ? 'role.restored' : 'role.created',
      entityType: 'Role',
      entityId: role.id,
      before: saved.before,
      after: { ...role, permissionIds },
      ipAddress: actor.ipAddress,
      requestId: actor.requestId,
    });

    return this.reads.getRole(role.id);
  }

  async updateRole(id: string, dto: UpdateRoleDto, actor: AdminActor) {
    const before = await this.reads.getRole(id);
    await this.access.assertMayChangeRole(actor.adminUserId, before);

    // A built-in role's identity is referenced by the seed and by permission
    // checks; renaming it makes the two disagree.
    if (before.isSystem && dto.name !== undefined && dto.name !== before.name) {
      throw new ConflictException({
        code: ErrorCode.ROLE_IS_SYSTEM,
        message: 'Built-in roles cannot be renamed',
      });
    }

    const changes =
      dto.description !== undefined ? { description: dto.description } : {};
    const role =
      dto.name !== undefined
        ? await this.repo.renameRole(id, { ...changes, name: dto.name })
        : await this.repo.updateRole(id, changes);
    if (!role) alreadyExists('A role with that name already exists');

    await this.audit.record({
      adminUserId: actor.adminUserId,
      action: 'role.updated',
      entityType: 'Role',
      entityId: id,
      before: { name: before.name, description: before.description },
      after: { name: role.name, description: role.description },
      ipAddress: actor.ipAddress,
      requestId: actor.requestId,
    });

    return this.reads.getRole(id);
  }

  async deleteRole(id: string, actor: AdminActor) {
    const before = await this.reads.getRole(id);
    await this.access.assertMayChangeRole(actor.adminUserId, before);

    if (before.isSystem) {
      throw new ConflictException({
        code: ErrorCode.ROLE_IS_SYSTEM,
        message: 'Built-in roles cannot be deleted',
      });
    }

    const assigned = await this.repo.countAdminsWithRole(id);
    if (assigned > 0) {
      throw new ConflictException({
        code: ErrorCode.ROLE_IN_USE,
        message: `${assigned} admin account(s) still use this role. Move them first.`,
        details: { adminUsers: assigned },
      });
    }

    await this.repo.updateRole(id, { deletedAt: new Date() });

    await this.audit.record({
      adminUserId: actor.adminUserId,
      action: 'role.deleted',
      entityType: 'Role',
      entityId: id,
      before,
      ipAddress: actor.ipAddress,
      requestId: actor.requestId,
    });

    return { id, deleted: true };
  }
}

function alreadyExists(message: string): never {
  throw new ConflictException({ code: ErrorCode.DUPLICATE_RESOURCE, message });
}
