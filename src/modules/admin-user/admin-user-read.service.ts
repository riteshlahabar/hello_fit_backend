import { Injectable } from '@nestjs/common';
import { AdminUserRepository } from './admin-user.repository';
import { notFound } from './admin-user.support';
import type { ListAdminUsersQueryDto } from './dto/admin-user.dto';

/** The admin account list and one account. */
@Injectable()
export class AdminUserReadService {
  constructor(private readonly repo: AdminUserRepository) {}

  async list(query: ListAdminUsersQueryDto) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;

    const { rows, total } = await this.repo.list({
      skip: (page - 1) * limit,
      take: limit,
      q: query.q,
      roleId: query.roleId,
      branchId: query.branchId,
      status: query.status,
      includeDeleted: query.includeDeleted,
    });

    return {
      rows,
      meta: { page, limit, total, pages: Math.max(1, Math.ceil(total / limit)) },
    };
  }

  async get(id: string) {
    const admin = await this.repo.find(id);
    if (!admin) notFound('Admin user');
    return admin;
  }
}
