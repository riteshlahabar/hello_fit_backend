import { Module } from '@nestjs/common';
import { AdminRoleController } from './admin-role.controller';
import { AdminRolePermissionService } from './admin-role-permission.service';
import { AdminRoleReadService } from './admin-role-read.service';
import { AdminRoleRepository } from './admin-role.repository';
import { AdminRoleService } from './admin-role.service';
import { AdminUserAccountService } from './admin-user-account.service';
import { AdminUserChecksService } from './admin-user-checks.service';
import { AdminUserController } from './admin-user.controller';
import { AdminUserPasswordService } from './admin-user-password.service';
import { AdminUserReadService } from './admin-user-read.service';
import { AdminUserRepository } from './admin-user.repository';
import { AdminUserService } from './admin-user.service';
import { AdminUserStatusService } from './admin-user-status.service';
import { RoleAccessRepository } from './role-access.repository';
import { RoleAccessService } from './role-access.service';
import { AuditModule } from '../audit/audit.module';

/**
 * Admin accounts, roles and permissions (spec 5.8). Admin-audience only.
 */
@Module({
  imports: [AuditModule],
  controllers: [AdminUserController, AdminRoleController],
  providers: [
    AdminUserService,
    AdminUserRepository,
    AdminUserReadService,
    AdminUserChecksService,
    AdminUserAccountService,
    AdminUserStatusService,
    AdminUserPasswordService,
    AdminRoleReadService,
    AdminRoleService,
    AdminRolePermissionService,
    AdminRoleRepository,
    RoleAccessService,
    RoleAccessRepository,
  ],
  exports: [AdminUserService],
})
export class AdminUserModule {}
