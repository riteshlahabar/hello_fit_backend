import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Req,
} from '@nestjs/common';
import type { Request } from 'express';
import {
  AllowAudience,
  CurrentUser,
  RequirePermissions,
} from '../../common/decorators/auth.decorators';
import { AdminUserService, type AdminActor } from './admin-user.service';
import {
  CreateRoleDto,
  SetRolePermissionsDto,
  UpdateRoleDto,
} from './dto/admin-role.dto';

/**
 * Roles and the permission catalogue (spec 5.8).
 *
 * The permission list is readable by anyone who can view admins — the role
 * editor has to render it — but changing a role is `admins:approve`, because
 * a permission edit silently widens what a whole group of people can do.
 */
@Controller('admin/roles')
@AllowAudience('admin')
export class AdminRoleController {
  constructor(private readonly admins: AdminUserService) {}

  private actorOf(adminUserId: string, req: Request): AdminActor {
    return {
      adminUserId,
      ipAddress: req.ip,
      requestId: req.headers['x-request-id'] as string | undefined,
    };
  }

  @Get()
  @RequirePermissions('admins:view')
  async list(@CurrentUser('id') adminUserId: string) {
    return { data: await this.admins.listRoles(adminUserId) };
  }

  /** The full (module, action) catalogue, for the role editor's checkboxes. */
  @Get('permissions')
  @RequirePermissions('admins:view')
  async permissions(@CurrentUser('id') adminUserId: string) {
    return { data: await this.admins.listPermissions(adminUserId) };
  }

  @Get(':id')
  @RequirePermissions('admins:view')
  async get(@Param('id', ParseUUIDPipe) id: string) {
    return { data: await this.admins.getRole(id) };
  }

  @Post()
  @RequirePermissions('admins:create')
  async create(
    @Body() dto: CreateRoleDto,
    @CurrentUser('id') adminUserId: string,
    @Req() req: Request,
  ) {
    return {
      data: await this.admins.createRole(dto, this.actorOf(adminUserId, req)),
      message: 'Role created',
    };
  }

  @Patch(':id')
  @RequirePermissions('admins:edit')
  async update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateRoleDto,
    @CurrentUser('id') adminUserId: string,
    @Req() req: Request,
  ) {
    return {
      data: await this.admins.updateRole(
        id,
        dto,
        this.actorOf(adminUserId, req),
      ),
      message: 'Role updated',
    };
  }

  @Put(':id/permissions')
  @RequirePermissions('admins:approve')
  async setPermissions(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: SetRolePermissionsDto,
    @CurrentUser('id') adminUserId: string,
    @Req() req: Request,
  ) {
    return {
      data: await this.admins.setRolePermissions(
        id,
        dto,
        this.actorOf(adminUserId, req),
      ),
      message: 'Permissions updated',
    };
  }

  @Delete(':id')
  @RequirePermissions('admins:delete')
  @HttpCode(HttpStatus.OK)
  async remove(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser('id') adminUserId: string,
    @Req() req: Request,
  ) {
    return {
      data: await this.admins.deleteRole(id, this.actorOf(adminUserId, req)),
      message: 'Role deleted',
    };
  }
}
