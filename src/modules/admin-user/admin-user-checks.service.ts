import {
  BadRequestException,
  ConflictException,
  Injectable,
} from '@nestjs/common';
import { AdminRoleRepository } from './admin-role.repository';
import { AdminUserRepository } from './admin-user.repository';
import { notFound, SUPER_ADMIN_SLUG } from './admin-user.support';
import { ErrorCode } from '../../common/errors/error-codes';
import type { Prisma } from '../../generated/prisma/client';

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
   * Makes a change that takes `id` out of the active super admins, unless it
   * is the last one. For delete, suspend and role change: all three remove the
   * last person who could undo it.
   *
   * The account is read again, checked and written under one lock, so two
   * super admins cannot remove each other at the same moment.
   */
  updateUnlessLastSuperAdmin(
    id: string,
    data: Prisma.AdminUserUpdateInput,
    verb: string,
  ) {
    return this.repo.whileSuperAdminsStay(async (tx) => {
      const admin = await this.repo.find(id, false, tx);
      if (!admin) notFound('Admin user');
      if (
        admin.role.slug === SUPER_ADMIN_SLUG &&
        (await this.repo.countActiveSuperAdmins(id, tx)) === 0
      ) {
        throw new ConflictException({
          code: ErrorCode.ADMIN_LAST_SUPER_ADMIN,
          message: `This is the only active super admin, so you cannot ${verb} it. Promote another admin first.`,
        });
      }
      return this.repo.update(id, data, tx);
    });
  }
}
