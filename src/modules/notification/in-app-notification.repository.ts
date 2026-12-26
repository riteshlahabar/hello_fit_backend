import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import type { Prisma } from '../../generated/prisma/client';

/** The in-app rows, for app users and for admins. */
@Injectable()
export class InAppNotificationRepository {
  constructor(private readonly prisma: PrismaService) {}

  createInApp(
    rows: Prisma.InAppNotificationUncheckedCreateInput[],
    db: Pick<Prisma.TransactionClient, 'inAppNotification'> = this.prisma,
  ) {
    return db.inAppNotification.createMany({ data: rows });
  }

  async listInApp(userId: string, unreadOnly: boolean, skip: number, take: number) {
    const where: Prisma.InAppNotificationWhereInput = {
      userId,
      deletedAt: null,
      ...(unreadOnly && { readAt: null }),
    };

    const [rows, total, unread] = await this.prisma.$transaction([
      this.prisma.inAppNotification.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip,
        take,
      }),
      this.prisma.inAppNotification.count({ where }),
      this.prisma.inAppNotification.count({
        where: { userId, deletedAt: null, readAt: null },
      }),
    ]);
    return { rows, total, unread };
  }

  countUnread(userId: string) {
    return this.prisma.inAppNotification.count({
      where: { userId, deletedAt: null, readAt: null },
    });
  }

  /** Scoped by `userId` so one user cannot mark another's notification read. */
  markRead(userId: string, id: string) {
    return this.prisma.inAppNotification.updateMany({
      where: { id, userId, deletedAt: null, readAt: null },
      data: { readAt: new Date() },
    });
  }

  /** The admin panel bell. Scoped by `adminUserId`, never by `userId`. */
  async listInAppForAdmin(
    adminUserId: string,
    unreadOnly: boolean,
    skip: number,
    take: number,
  ) {
    const where = {
      adminUserId,
      deletedAt: null,
      ...(unreadOnly ? { readAt: null } : {}),
    };

    const [rows, total, unread] = await this.prisma.$transaction([
      this.prisma.inAppNotification.findMany({
        where,
        orderBy: { createdAt: "desc" as const },
        skip,
        take,
      }),
      this.prisma.inAppNotification.count({ where }),
      this.prisma.inAppNotification.count({
        where: { adminUserId, deletedAt: null, readAt: null },
      }),
    ]);
    return { rows, total, unread };
  }

  markReadForAdmin(adminUserId: string, id: string) {
    return this.prisma.inAppNotification.updateMany({
      where: { id, adminUserId, deletedAt: null, readAt: null },
      data: { readAt: new Date() },
    });
  }

  markAllRead(userId: string) {
    return this.prisma.inAppNotification.updateMany({
      where: { userId, deletedAt: null, readAt: null },
      data: { readAt: new Date() },
    });
  }
}
