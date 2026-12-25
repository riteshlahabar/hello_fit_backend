import { Injectable } from '@nestjs/common';
import { AdminUserChecksService } from './admin-user-checks.service';
import { AdminUserReadService } from './admin-user-read.service';
import { AdminUserRepository } from './admin-user.repository';
import { selfAction, type AdminActor } from './admin-user.support';
import { RoleAccessService } from './role-access.service';
import { AuditService } from '../audit/audit.service';
import type { ChangeAdminStatusDto } from './dto/admin-user.dto';

/** Switching an admin account on or off, and deleting it. */
@Injectable()
export class AdminUserStatusService {
  constructor(
    private readonly repo: AdminUserRepository,
    private readonly reads: AdminUserReadService,
    private readonly checks: AdminUserChecksService,
    private readonly access: RoleAccessService,
    private readonly audit: AuditService,
  ) {}

  async changeStatus(
    id: string,
    dto: ChangeAdminStatusDto,
    actor: AdminActor,
  ) {
    const before = await this.reads.get(id);
    await this.access.assertMayManage(actor.adminUserId, before.role);

    if (id === actor.adminUserId) {
      selfAction('You cannot change your own account status');
    }
    if (dto.status !== 'ACTIVE') {
      await this.checks.assertNotLastSuperAdmin(before, 'deactivate');
    }

    const admin = await this.repo.update(id, { status: dto.status });

    // Losing ACTIVE has to end the session too. The access token lives 15
    // minutes and the refresh token would keep minting new ones.
    if (dto.status !== 'ACTIVE') {
      await this.repo.revokeRefreshTokens(id);
    }

    await this.audit.record({
      adminUserId: actor.adminUserId,
      action: 'admin_user.status_changed',
      entityType: 'AdminUser',
      entityId: id,
      before: { status: before.status },
      after: { status: admin.status },
      reason: dto.reason,
      ipAddress: actor.ipAddress,
      requestId: actor.requestId,
    });

    return admin;
  }

  async remove(id: string, actor: AdminActor) {
    const before = await this.reads.get(id);
    await this.access.assertMayManage(actor.adminUserId, before.role);

    if (id === actor.adminUserId) {
      selfAction('You cannot delete your own account');
    }
    await this.checks.assertNotLastSuperAdmin(before, 'delete');

    const admin = await this.repo.update(id, {
      status: 'DELETED',
      deletedAt: new Date(),
    });
    await this.repo.revokeRefreshTokens(id);

    await this.audit.record({
      adminUserId: actor.adminUserId,
      action: 'admin_user.deleted',
      entityType: 'AdminUser',
      entityId: id,
      before,
      after: admin,
      ipAddress: actor.ipAddress,
      requestId: actor.requestId,
    });

    return { id, deleted: true };
  }
}
