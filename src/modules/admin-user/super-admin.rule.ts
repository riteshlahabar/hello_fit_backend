import { ForbiddenException } from '@nestjs/common';
import { ErrorCode } from '../../common/errors/error-codes';
import { SUPER_ADMIN_SLUG } from '../../common/guards/permissions.guard';
import type { AdminUserRepository } from './admin-user.repository';

/**
 * Only a super admin may touch a super admin's account, or make somebody one.
 *
 * The `admins:*` permissions can be granted to any role, and without this a
 * holder could reset a super admin's password, or give the role to an account
 * of their own, and so take over everything.
 *
 * `roleSlugs` are the roles involved: the target's own, and the one being
 * granted. The caller's role is read from the database, not from the token.
 */
export async function assertMayTouchRoles(
  repo: AdminUserRepository,
  callerId: string,
  roleSlugs: string[],
): Promise<void> {
  if (!roleSlugs.includes(SUPER_ADMIN_SLUG)) return;

  const caller = await repo.find(callerId);
  if (caller?.role.slug === SUPER_ADMIN_SLUG) return;

  throw new ForbiddenException({
    code: ErrorCode.FORBIDDEN,
    message: 'Only a super admin can manage a super admin account',
  });
}
