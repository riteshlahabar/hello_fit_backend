import { BadRequestException, Injectable } from '@nestjs/common';
import { AdminCustomerReadService } from './admin-customer-read.service';
import { CustomerSessionRepository } from './customer-session.repository';
import { CustomerRepository } from './customer.repository';
import { AuditService } from '../audit/audit.service';
import { ErrorCode } from '../../common/errors/error-codes';
import { parseCalendarDate } from '../../common/dates/calendar';
import type {
  AdminUpdateCustomerDto,
  BlockCustomerDto,
  ChangeCustomerStatusDto,
} from './dto/admin-customer.dto';

/**
 * Context carried into the audit trail. The token subject on an admin route is
 * the `AdminUser.id` — the same shape `InstructorService` uses, and for the
 * same reason: `AdminUser` has no `userId` column to resolve.
 */
export interface AdminActor {
  adminUserId: string;
  ipAddress?: string;
  requestId?: string;
}

/** What an admin changes on a customer, each with its audit entry. */
@Injectable()
export class AdminCustomerWriteService {
  constructor(
    private readonly reads: AdminCustomerReadService,
    private readonly repo: CustomerRepository,
    private readonly sessions: CustomerSessionRepository,
    private readonly audit: AuditService,
  ) {}

  /**
   * Ops correcting the profile on a support call. The health notes are the
   * reason this exists: a customer who cannot get the app to save them leaves
   * the teacher arriving without knowing about an injury.
   */
  async updateForAdmin(
    customerId: string,
    dto: AdminUpdateCustomerDto,
    actor: AdminActor,
  ) {
    const profile = await this.reads.requireProfileById(customerId);

    const updated = await this.repo.updateProfile(profile.id, {
      ...(dto.name !== undefined && { name: dto.name }),
      // Null clears a field. The gender column has no null: unanswered is
      // UNDISCLOSED, its default.
      ...(dto.gender !== undefined && { gender: dto.gender ?? 'UNDISCLOSED' }),
      // A date of birth is a calendar day, not an instant — parsing it as one
      // shifts it by a day either side of UTC midnight.
      ...(dto.dob !== undefined && {
        dob: dto.dob ? parseCalendarDate(dto.dob) : null,
      }),
      ...(dto.goal !== undefined && { goal: dto.goal }),
      ...(dto.healthNotes !== undefined && { healthNotes: dto.healthNotes }),
    });

    await this.audit.record({
      adminUserId: actor.adminUserId,
      action: 'customer.updated',
      entityType: 'CustomerProfile',
      entityId: profile.id,
      before: {
        name: profile.name,
        gender: profile.gender,
        goal: profile.goal,
        healthNotes: profile.healthNotes,
      },
      after: {
        name: updated.name,
        gender: updated.gender,
        goal: updated.goal,
        healthNotes: updated.healthNotes,
      },
      ipAddress: actor.ipAddress,
      requestId: actor.requestId,
    });

    return updated;
  }

  /**
   * Suspends or reinstates the login. `DELETED` is refused here: removing a
   * customer is `DELETE /admin/customers/:id` (`record-removal/`), which
   * checks for open sessions and money first.
   */
  async changeStatusForAdmin(
    customerId: string,
    dto: ChangeCustomerStatusDto,
    actor: AdminActor,
  ) {
    const profile = await this.reads.requireProfileById(customerId);

    if (dto.status === 'DELETED') {
      throw new BadRequestException({
        code: ErrorCode.VALIDATION_FAILED,
        message:
          'Deleting a customer has its own action, not a status change',
      });
    }

    const user = await this.repo.updateUserStatus(
      profile.userId,
      dto.status,
      dto.reason,
    );

    // Suspended and still holding a valid refresh token is suspended in name
    // only — the app would keep rotating it.
    let revokedSessions = 0;
    if (dto.status !== 'ACTIVE') {
      const { count } = await this.repo.revokeRefreshTokens(profile.userId);
      revokedSessions = count;
    }

    const upcomingSessions = await this.sessions.countUpcomingSessionsForCustomer(
      profile.id,
    );

    await this.audit.record({
      adminUserId: actor.adminUserId,
      action: 'customer.status_changed',
      entityType: 'User',
      entityId: profile.userId,
      before: { status: profile.user.status },
      after: { status: user.status },
      reason: dto.reason,
      ipAddress: actor.ipAddress,
      requestId: actor.requestId,
    });

    return { ...profile, user, revokedSessions, upcomingSessions };
  }

  /**
   * The blacklist (spec 4.6). Distinct from a suspension: the account still
   * works, but `booking.create` refuses a blocked customer — which is why the
   * response reports how many sessions are already on the calendar.
   */
  async setBlockedForAdmin(
    customerId: string,
    dto: BlockCustomerDto,
    actor: AdminActor,
  ) {
    const profile = await this.reads.requireProfileById(customerId);

    if (dto.isBlocked && !dto.reason) {
      throw new BadRequestException({
        code: ErrorCode.VALIDATION_FAILED,
        message: 'A reason is required when blocking a customer',
      });
    }

    const updated = await this.repo.updateProfile(profile.id, {
      isBlocked: dto.isBlocked,
      blockReason: dto.isBlocked ? (dto.reason ?? null) : null,
    });

    const upcomingSessions = await this.sessions.countUpcomingSessionsForCustomer(
      profile.id,
    );

    await this.audit.record({
      adminUserId: actor.adminUserId,
      action: dto.isBlocked ? 'customer.blocked' : 'customer.unblocked',
      entityType: 'CustomerProfile',
      entityId: profile.id,
      before: { isBlocked: profile.isBlocked, blockReason: profile.blockReason },
      after: { isBlocked: updated.isBlocked, blockReason: updated.blockReason },
      reason: dto.reason,
      ipAddress: actor.ipAddress,
      requestId: actor.requestId,
    });

    return { ...updated, upcomingSessions };
  }
}
