import { ConflictException, Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import type { SessionStatus } from '../../generated/prisma/enums';
import { SettingsService } from '../settings/settings.service';
import { ErrorCode } from '../../common/errors/error-codes';
import {
  computeEarning,
  resolveCommissionPercent,
} from '../payout/commission.calculator';

/** Completes a session and raises its earning. */
@Injectable()
export class SessionCompletionService {
  private readonly logger = new Logger('SessionService');

  constructor(
    private readonly prisma: PrismaService,
    private readonly settings: SettingsService,
  ) {}

  /**
   * Shared completion path for check-out and page 32's End session. Creating
   * the earning and flipping the status happen in one transaction so a
   * completed session can never exist without its earning row.
   */
  async completeSession(params: {
    session: {
      id: string;
      bookingId: string;
      status: string;
      serviceId: string;
      sessionValue: unknown;
    };
    instructorId: string;
    completedAt: Date;
    actualDurationMin?: number;
    notes?: string;
    actorType: 'INSTRUCTOR';
    reason: string;
  }) {
    const payoutPolicy = this.settings.get('payout');

    // The service states the commission; a provider with their own percent
    // overrides it (client, 19 Nov 2026 — state/pricing-rules.md).
    const [service, provider] = await Promise.all([
      this.prisma.service.findUniqueOrThrow({
        where: { id: params.session.serviceId },
        select: { commissionPct: true },
      }),
      this.prisma.instructorProfile.findUniqueOrThrow({
        where: { id: params.instructorId },
        select: { commissionPct: true },
      }),
    ]);

    const commission = resolveCommissionPercent({
      instructorPct:
        provider.commissionPct === null ? null : Number(provider.commissionPct),
      servicePct: Number(service.commissionPct),
    });

    const earning = computeEarning(
      {
        sessionValue: Number(params.session.sessionValue),
        completedAt: params.completedAt,
      },
      commission,
      payoutPolicy,
    );

    return this.prisma.$transaction(async (tx) => {
      // Only from the status the caller checked, so a double tap, or a
      // cancellation that got there first, cannot complete it twice.
      const claimed = await tx.bookingSession.updateMany({
        where: {
          id: params.session.id,
          status: params.session.status as SessionStatus,
        },
        data: {
          status: 'COMPLETED',
          completedAt: params.completedAt,
          ...(params.notes ? { notesByInstructor: params.notes } : {}),
        },
      });

      if (claimed.count === 0) {
        throw new ConflictException({
          code: ErrorCode.DUPLICATE_RESOURCE,
          message: 'This session has just been updated. Refresh and check it.',
        });
      }

      if (params.actualDurationMin !== undefined) {
        await tx.checkIn.updateMany({
          where: { sessionId: params.session.id },
          data: {
            checkOutAt: params.completedAt,
            actualDurationMin: params.actualDurationMin,
          },
        });
      }

      // upsert, not create: a session must never be paid for twice, however
      // many ways there are to end it.
      const created = await tx.earning.upsert({
        where: { sessionId: params.session.id },
        create: {
          sessionId: params.session.id,
          instructorId: params.instructorId,
          sessionValue: earning.sessionValue,
          commissionAmount: earning.commissionAmount,
          deductions: earning.deductions,
          netAmount: earning.netAmount,
          status: 'PENDING',
          payableFrom: earning.payableFrom,
          commissionRuleId: null,
        },
        update: {},
      });

      await tx.bookingStatusHistory.create({
        data: {
          bookingId: params.session.bookingId,
          sessionId: params.session.id,
          fromStatus: params.session.status as never,
          toStatus: 'COMPLETED',
          actorType: params.actorType,
          actorId: params.instructorId,
          reason: params.reason,
        },
      });

      this.logger.log(
        `Session ${params.session.id} completed: value ${earning.sessionValue}, commission ${earning.commissionAmount}, net ${earning.netAmount}`,
      );

      return {
        sessionId: params.session.id,
        completedAt: params.completedAt,
        earning: {
          id: created.id,
          sessionValue: earning.sessionValue,
          commissionAmount: earning.commissionAmount,
          netAmount: earning.netAmount,
          status: created.status,
          payableFrom: earning.payableFrom,
        },
      };
    });
  }
}
