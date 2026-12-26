import { ConflictException, Injectable } from '@nestjs/common';
import * as bcrypt from 'bcryptjs';
import { AdminUserChecksService } from './admin-user-checks.service';
import { AdminUserReadService } from './admin-user-read.service';
import { AdminUserRepository } from './admin-user.repository';
import {
  BCRYPT_ROUNDS,
  selfAction,
  type AdminActor,
} from './admin-user.support';
import { RoleAccessService } from './role-access.service';
import { AuditService } from '../audit/audit.service';
import { ErrorCode } from '../../common/errors/error-codes';
import type { Prisma } from '../../generated/prisma/client';
import type {
  CreateAdminUserDto,
  UpdateAdminUserDto,
} from './dto/admin-user.dto';

/** Creating an admin account and editing its details. */
@Injectable()
export class AdminUserAccountService {
  constructor(
    private readonly repo: AdminUserRepository,
    private readonly reads: AdminUserReadService,
    private readonly checks: AdminUserChecksService,
    private readonly access: RoleAccessService,
    private readonly audit: AuditService,
  ) {}

  async create(dto: CreateAdminUserDto, actor: AdminActor) {
    const existing = await this.repo.findByEmail(dto.email);
    if (existing) {
      // Including soft-deleted rows: the email column is uniquely indexed
      // without a deletedAt predicate, so a "deleted" admin still holds it.
      throw new ConflictException({
        code: ErrorCode.DUPLICATE_RESOURCE,
        message: existing.deletedAt
          ? 'An archived admin account already uses that email'
          : 'An admin account already uses that email',
      });
    }

    const role = await this.checks.requireRole(dto.roleId);
    await this.access.assertMayGive(actor.adminUserId, role);
    if (dto.branchId) await this.checks.requireUsableBranch(dto.branchId);

    const admin = await this.repo.create({
      email: dto.email,
      name: dto.name,
      mobile: dto.mobile,
      passwordHash: await bcrypt.hash(dto.password, BCRYPT_ROUNDS),
      status: dto.status ?? 'ACTIVE',
      role: { connect: { id: dto.roleId } },
      ...(dto.branchId ? { branch: { connect: { id: dto.branchId } } } : {}),
      createdBy: { connect: { id: actor.adminUserId } },
    });

    await this.audit.record({
      adminUserId: actor.adminUserId,
      action: 'admin_user.created',
      entityType: 'AdminUser',
      entityId: admin.id,
      after: admin,
      ipAddress: actor.ipAddress,
      requestId: actor.requestId,
    });

    return admin;
  }

  async update(id: string, dto: UpdateAdminUserDto, actor: AdminActor) {
    const before = await this.reads.get(id);
    await this.access.assertMayManage(actor.adminUserId, before.role);

    const newRoleId = dto.roleId !== before.roleId ? dto.roleId : undefined;
    if (newRoleId) {
      if (id === actor.adminUserId) {
        selfAction('You cannot change your own role');
      }
      const role = await this.checks.requireRole(newRoleId);
      await this.access.assertMayGive(actor.adminUserId, role);
    }

    if (dto.branchId) await this.checks.requireUsableBranch(dto.branchId);

    const changes: Prisma.AdminUserUpdateInput = {
      ...(dto.name !== undefined ? { name: dto.name } : {}),
      ...(dto.mobile !== undefined ? { mobile: dto.mobile } : {}),
      ...(newRoleId ? { role: { connect: { id: newRoleId } } } : {}),
      // Null is every branch — head office.
      ...(dto.branchId !== undefined
        ? {
            branch: dto.branchId
              ? { connect: { id: dto.branchId } }
              : { disconnect: true },
          }
        : {}),
    };
    const admin = newRoleId
      ? await this.checks.updateUnlessLastSuperAdmin(
          id,
          changes,
          'change the role of',
        )
      : await this.repo.update(id, changes);

    await this.audit.record({
      adminUserId: actor.adminUserId,
      action: 'admin_user.updated',
      entityType: 'AdminUser',
      entityId: id,
      before,
      after: admin,
      ipAddress: actor.ipAddress,
      requestId: actor.requestId,
    });

    return admin;
  }
}
