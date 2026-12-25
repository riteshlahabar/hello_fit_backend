import { BadRequestException, Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { ErrorCode } from '../../common/errors/error-codes';
import { SessionCodeLock } from './session-code.lock';
import { SessionCompletionService } from './session-completion.service';
import { SessionOwnershipService } from './session-ownership.service';

/** The check-out that ends a session the older route started. */
@Injectable()
export class SessionCheckOutService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly ownership: SessionOwnershipService,
    private readonly codes: SessionCodeLock,
    private readonly completion: SessionCompletionService,
  ) {}

  /**
   * Check-out completes the session, which is the event that creates the
   * earning row, so commission is resolved here (spec 3.7). It needs the
   * customer's End OTP, like page 32's End session (client, 24-12-2026).
   */
  async checkOut(
    instructorId: string,
    sessionId: string,
    input: { otp: string; notes?: string },
  ) {
    const session = await this.ownership.requireOwnSession(instructorId, sessionId);

    if (session.status !== 'IN_PROGRESS') {
      throw new BadRequestException({
        code: ErrorCode.VALIDATION_FAILED,
        message: `Cannot check out from status ${session.status}`,
      });
    }

    await this.codes.check(
      session.id,
      'End OTP',
      session.checkOutOtp,
      input.otp,
    );

    const checkIn = await this.prisma.checkIn.findUnique({
      where: { sessionId },
    });

    if (!checkIn) {
      throw new BadRequestException({
        code: ErrorCode.VALIDATION_FAILED,
        message: 'No check-in found for this session',
      });
    }

    const now = new Date();
    const actualDurationMin = Math.max(
      1,
      Math.round((now.getTime() - checkIn.checkInAt.getTime()) / 60_000),
    );

    return this.completion.completeSession({
      session,
      instructorId,
      completedAt: now,
      actualDurationMin,
      notes: input.notes,
      actorType: 'INSTRUCTOR',
      reason: 'Checked out',
    });
  }
}
