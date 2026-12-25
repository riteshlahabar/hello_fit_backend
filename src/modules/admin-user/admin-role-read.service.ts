import { Injectable } from '@nestjs/common';
import { AdminRoleRepository } from './admin-role.repository';
import { notFound } from './admin-user.support';
import { RoleAccessService } from './role-access.service';

/** The role list, one role, and the permission catalogue. */
@Injectable()
export class AdminRoleReadService {
  constructor(
    private readonly repo: AdminRoleRepository,
    private readonly access: RoleAccessService,
  ) {}

  async listRoles(callerId: string) {
    return this.access.markRoles(callerId, await this.repo.listRoles());
  }

  async getRole(id: string) {
    const role = await this.repo.findRole(id);
    if (!role) notFound('Role');
    return role;
  }

  async listPermissions(callerId: string) {
    return this.access.markPermissions(
      callerId,
      await this.repo.listPermissions(),
    );
  }
}
