import { BadRequestException, Injectable } from '@nestjs/common';
import * as bcrypt from 'bcryptjs';
import { AdminUserReadService } from './admin-user-read.service';
import { AdminUserRepository } from './admin-user.repository';
import {
  BCRYPT_ROUNDS,
  notFound,
  selfAction,
  type AdminActor,
} from './admin-user.support';
import { RoleAccessService } from './role-access.service';
import { AuditService } from '../audit/audit.service';
import { ErrorCode } from '../../common/errors/error-codes';
import type {
  ChangeOwnPasswordDto,
  ResetAdminPasswordDto,
} from './dto/admin-user.dto';

/** Resetting a colleague's password and changing one's own. */
@Injectable()
export class AdminUserPasswordService {
  constructor(
    private readonly repo: AdminUserRepository,
    private readonly reads: AdminUserReadService,
    private readonly access: RoleAccessService,
    private readonly audit: AuditService,
  ) {}

  /**
   * An admin resets a colleague's password. Every session of theirs is
   * revoked: a password reset usually means the old one is compromised, and
   * leaving live refresh tokens behind defeats the reset.
   *
   * Not for one's own account: `changeOwnPassword` asks for the current
   * password, and this route must not be a way around that.
   *
   * The new password is never echoed back and never written to the audit row.
   */
  async resetPassword(
    id: string,
    dto: ResetAdminPasswordDto,
    actor: AdminActor,
  ) {
    const target = await this.reads.get(id);
    // `target.id`, not the `id` from the URL, which may be in capitals.
    if (target.id === actor.adminUserId) {
      selfAction(
        'To change your own password you must give the current one. Use change password instead.',
      );
    }
    await this.access.assertMayManage(actor.adminUserId, target.role);

    await this.repo.update(id, {
      passwordHash: await bcrypt.hash(dto.password, BCRYPT_ROUNDS),
    });
    await this.repo.revokeRefreshTokens(id);

    await this.audit.record({
      adminUserId: actor.adminUserId,
      action: 'admin_user.password_reset',
      entityType: 'AdminUser',
      entityId: id,
      after: { email: target.email, sessionsRevoked: true },
      ipAddress: actor.ipAddress,
      requestId: actor.requestId,
    });

    return { id, passwordReset: true };
  }

  /** An admin changing their own password, which requires the current one. */
  async changeOwnPassword(dto: ChangeOwnPasswordDto, actor: AdminActor) {
    const me = await this.repo.findForPasswordCheck(actor.adminUserId);
    if (!me) notFound('Admin user');

    const matches = await bcrypt.compare(dto.currentPassword, me.passwordHash);
    if (!matches) {
      throw new BadRequestException({
        code: ErrorCode.UNAUTHENTICATED,
        message: 'Current password is incorrect',
      });
    }

    await this.repo.update(actor.adminUserId, {
      passwordHash: await bcrypt.hash(dto.newPassword, BCRYPT_ROUNDS),
    });
    // Other sessions are revoked; the caller keeps their current access token
    // until it expires, which is what every password-change flow does.
    await this.repo.revokeRefreshTokens(actor.adminUserId);

    await this.audit.record({
      adminUserId: actor.adminUserId,
      action: 'admin_user.password_changed',
      entityType: 'AdminUser',
      entityId: actor.adminUserId,
      after: { sessionsRevoked: true },
      ipAddress: actor.ipAddress,
      requestId: actor.requestId,
    });

    return { changed: true };
  }
}
