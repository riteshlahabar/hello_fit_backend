import { Injectable } from '@nestjs/common';
import { InAppNotificationRepository } from './in-app-notification.repository';

/** Reading the in-app list and marking it read, for app users and admins. */
@Injectable()
export class InAppNotificationService {
  constructor(private readonly repo: InAppNotificationRepository) {}

  listInApp(userId: string, unreadOnly: boolean, page: number, limit: number) {
    return this.repo
      .listInApp(userId, unreadOnly, (page - 1) * limit, limit)
      .then(({ rows, total, unread }) => ({
        rows,
        meta: {
          page,
          limit,
          total,
          unread,
          pages: Math.max(1, Math.ceil(total / limit)),
        },
      }));
  }

  async markRead(userId: string, id: string) {
    const result = await this.repo.markRead(userId, id);
    return { id, updated: result.count, unread: await this.repo.countUnread(userId) };
  }

  async markAllRead(userId: string) {
    const result = await this.repo.markAllRead(userId);
    return { updated: result.count, unread: 0 };
  }

  /** The admin panel bell, scoped to the calling admin. */
  async listInAppForAdmin(
    adminUserId: string,
    unreadOnly: boolean,
    page: number,
    limit: number,
  ) {
    const { rows, total, unread } = await this.repo.listInAppForAdmin(
      adminUserId,
      unreadOnly,
      (page - 1) * limit,
      limit,
    );
    return {
      rows,
      meta: {
        page,
        limit,
        total,
        unread,
        pages: Math.max(1, Math.ceil(total / limit)),
      },
    };
  }

  async markReadForAdmin(adminUserId: string, id: string) {
    const result = await this.repo.markReadForAdmin(adminUserId, id);
    return { id, updated: result.count };
  }
}
