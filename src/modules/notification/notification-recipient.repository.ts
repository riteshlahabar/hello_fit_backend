import { Injectable } from '@nestjs/common';
import { SUPER_ADMIN_SLUG } from '../../common/guards/permissions.guard';
import { PrismaService } from '../../prisma/prisma.service';
import type { AdminTarget } from './emit-input';

/** Who an event goes to. */
@Injectable()
export class NotificationRecipientRepository {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Admin recipients for an `ADMIN`-audience event.
   *
   * Queries `adminUser`, **not** `user`: there is no `UserRole.ADMIN` and
   * `AdminUser` is a standalone table. An earlier version of this filtered
   * `user.roles has 'ADMIN'`, which Prisma rejected at runtime and took the
   * whole document-rejection request down with it.
   *
   * With a `permission` ("module:action"), only the admins whose role holds
   * it; Super Admin always does, as in `PermissionsGuard`. With an
   * `adminUserId`, only that admin.
   */
  findAdminRecipients(target?: AdminTarget) {
    const permission =
      target && 'permission' in target ? target.permission : undefined;
    const [module, action] = permission?.split(':') ?? [];
    return this.prisma.adminUser.findMany({
      where: {
        status: 'ACTIVE',
        deletedAt: null,
        ...(target && 'adminUserId' in target && { id: target.adminUserId }),
        ...(permission && {
          role: {
            OR: [
              { slug: SUPER_ADMIN_SLUG },
              { rolePermissions: { some: { permission: { module, action } } } },
            ],
          },
        }),
      },
      select: { id: true, email: true, mobile: true },
    });
  }

  findUserForNotify(userId: string) {
    return this.prisma.user.findFirst({
      where: { id: userId, deletedAt: null },
      select: { id: true, mobile: true, email: true, language: true },
    });
  }

  /** Resolves an instructor or customer profile id to the user behind it. */
  findUserIdByInstructorId(instructorId: string) {
    return this.prisma.instructorProfile.findFirst({
      where: { id: instructorId, deletedAt: null },
      select: { userId: true },
    });
  }

  findUserIdByCustomerId(customerId: string) {
    return this.prisma.customerProfile.findFirst({
      where: { id: customerId, deletedAt: null },
      select: { userId: true },
    });
  }
}
