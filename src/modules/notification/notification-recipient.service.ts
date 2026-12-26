import { Injectable } from '@nestjs/common';
import type { AdminTarget, EmitTarget } from './emit-input';
import { NotificationRecipientRepository } from './notification-recipient.repository';

/** Turns the target of an event into the people who get it. */
@Injectable()
export class NotificationRecipientService {
  constructor(private readonly repo: NotificationRecipientRepository) {}

  // Admins are AdminUser rows with no User and no devices, so they are
  // enqueued against `adminUserId` and get a different recipient shape.
  async resolveAdmins(target?: AdminTarget) {
    return (await this.repo.findAdminRecipients(target)).map((a) => ({
      adminUserId: a.id,
      userId: null,
      mobile: a.mobile,
      email: a.email,
      language: 'en',
    }));
  }

  /**
   * One recipient shape for both app roles, so `emit` does not branch on which
   * kind of id the caller happened to have.
   */
  async resolveRecipients(target: EmitTarget): Promise<
    Array<{
      userId: string | null;
      adminUserId: string | null;
      mobile: string | null;
      email: string | null;
      language: string;
    }>
  > {
    const userId = await this.resolveUserId(target);
    if (!userId) return [];

    const user = await this.repo.findUserForNotify(userId);
    if (!user) return [];

    return [
      {
        userId: user.id,
        adminUserId: null,
        mobile: user.mobile,
        email: user.email,
        language: user.language,
      },
    ];
  }

  private async resolveUserId(target: EmitTarget): Promise<string | null> {
    if (target.userId) return target.userId;

    if (target.instructorId) {
      const row = await this.repo.findUserIdByInstructorId(target.instructorId);
      return row?.userId ?? null;
    }

    if (target.customerId) {
      const row = await this.repo.findUserIdByCustomerId(target.customerId);
      return row?.userId ?? null;
    }

    return null;
  }
}
