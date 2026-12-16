import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import {
  customerBlockers,
  customerBookings,
  instructorBlockers,
  instructorBookings,
} from './removal-blockers';
import { notFound, refuseIfBooked, refuseIfHeld } from './removal.errors';
import { releaseAccount, type RemovableUser } from './release-account';
import type { Prisma } from '../../generated/prisma/client';
import type { AdminActor } from '../instructor/instructor-actor';

const ACCOUNT = {
  id: true,
  mobile: true,
  email: true,
  roles: true,
  customerProfile: { select: { id: true, deletedAt: true } },
  instructorProfile: { select: { id: true, deletedAt: true } },
} as const;

/**
 * Admin delete for customers and trainers (client, 16-12-2026).
 *
 * Soft delete: bookings, payments, earnings and reviews keep pointing at the
 * profile. Refused while any booking is left or money is pending.
 */
@Injectable()
export class AccountRemovalService {
  constructor(private readonly prisma: PrismaService) {}

  async removeCustomer(id: string, reason: string, actor: AdminActor) {
    await this.prisma.$transaction(async (tx) => {
      const profile = await tx.customerProfile.findFirst({
        where: { id, deletedAt: null },
        select: { id: true, name: true, user: { select: ACCOUNT } },
      });
      if (!profile) throw notFound('Customer');
      refuseIfBooked('customer', await customerBookings(tx, id));
      refuseIfHeld('customer', await customerBlockers(tx, id));

      const other = profile.user.instructorProfile;
      const userId = await releaseAccount(
        tx,
        profile.user,
        'CUSTOMER',
        other !== null && other.deletedAt === null,
      );
      await tx.customerProfile.update({
        where: { id },
        data: { deletedAt: new Date(), userId },
      });
      await this.audit(tx, 'CustomerProfile', profile, reason, actor);
    });
    return { id };
  }

  async removeInstructor(id: string, reason: string, actor: AdminActor) {
    await this.prisma.$transaction(async (tx) => {
      const profile = await tx.instructorProfile.findFirst({
        where: { id, deletedAt: null },
        select: { id: true, name: true, user: { select: ACCOUNT } },
      });
      if (!profile) throw notFound('Trainer');
      refuseIfBooked('trainer', await instructorBookings(tx, id));
      refuseIfHeld('trainer', await instructorBlockers(tx, id));

      const other = profile.user.customerProfile;
      const userId = await releaseAccount(
        tx,
        profile.user,
        'INSTRUCTOR',
        other !== null && other.deletedAt === null,
      );
      await tx.instructorProfile.update({
        where: { id },
        data: { deletedAt: new Date(), userId, dutyStatus: 'OFF_DUTY' },
      });
      await this.audit(tx, 'InstructorProfile', profile, reason, actor);
    });
    return { id };
  }

  /**
   * Written inside the transaction, not through `AuditService`, which swallows
   * a failed write. This row is the only place the old mobile and email
   * survive, so a delete that cannot record them must not happen.
   */
  private async audit(
    tx: Prisma.TransactionClient,
    entityType: 'CustomerProfile' | 'InstructorProfile',
    profile: { id: string; name: string; user: RemovableUser },
    reason: string,
    actor: AdminActor,
  ) {
    const { id: userId, mobile, email, roles } = profile.user;
    await tx.auditLog.create({
      data: {
        adminUserId: actor.adminUserId,
        action:
          entityType === 'CustomerProfile'
            ? 'customer.deleted'
            : 'instructor.deleted',
        entityType,
        entityId: profile.id,
        before: { name: profile.name, userId, mobile, email, roles },
        after: { deleted: true },
        reason,
        ipAddress: actor.ipAddress,
        requestId: actor.requestId,
      },
    });
  }
}
