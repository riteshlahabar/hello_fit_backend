import {
  BadRequestException,
  ConflictException,
  Injectable,
} from '@nestjs/common';
import { AdminRoleRepository } from './admin-role.repository';
import { AdminUserRepository } from './admin-user.repository';
import { notFound, SUPER_ADMIN_SLUG } from './admin-user.support';
import { ErrorCode } from '../../common/errors/error-codes';

/** What an account change is checked against: role, branch, last super admin. */
@Injectable()
export class AdminUserChecksService {
  constructor(
    private readonly repo: AdminUserRepository,
    private readonly roles: AdminRoleRepository,
  ) {}

  async requireRole(roleId: string) {
    const role = await this.roles.findRole(roleId);
    if (!role) notFound('Role');
    return role;
  }

  async requireUsableBranch(branchId: string) {
    const branch = await this.repo.findBranch(branchId);
    if (!branch) notFound('Branch');
    if (!branch.isActive) {
      throw new BadRequestException({
        code: ErrorCode.MASTER_PARENT_INACTIVE,
        message: 'That branch is not active',
      });
    }
  }

  /**
   * Refuses the action when `admin` is the last active super admin. Checked
   * for delete, suspend and role change — all three remove the last person who
   * could undo it.
   */
  async assertNotLastSuperAdmin(
    admin: { id: string; role: { slug: string } },
    verb: string,
  ) {
    if (admin.role.slug !== SUPER_ADMIN_SLUG) return;
    if ((await this.repo.countActiveSuperAdmins(admin.id)) === 0) {
      throw new ConflictException({
        code: ErrorCode.ADMIN_LAST_SUPER_ADMIN,
        message: `This is the only active super admin, so you cannot ${verb} it. Promote another admin first.`,
      });
    }
  }
}
