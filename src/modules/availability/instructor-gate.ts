import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { ErrorCode } from '../../common/errors/error-codes';
import type { PrismaService } from '../../prisma/prisma.service';
import { requireTrainingDone } from '../training/training-gate';

export interface AvailabilityCaller {
  instructorId: string;
  /** Approved *and* active — the only state that may write availability. */
  approved: boolean;
  /** Null until the trainer sets a break — `session-gap.ts`. */
  sessionGapMin: number | null;
  /** Null until the trainer passes the training questions. */
  trainingCompletedAt: Date | null;
}

/**
 * Who is calling `/app/instructor/availability`, resolved from the token.
 *
 * A local resolver rather than `TrainerAppModule`'s `InstructorContextService`:
 * importing that module here would close a cycle, because it imports
 * `AssignmentModule`, which imports this one. The same private-helper shape as
 * `InstructorBankService.requireInstructorId` — that is the established
 * pattern for an `/app/instructor/*` route outside the trainer-app module.
 */
export async function resolveCaller(
  prisma: PrismaService,
  userId: string,
): Promise<AvailabilityCaller> {
  const profile = await prisma.instructorProfile.findFirst({
    where: { userId, deletedAt: null },
    select: {
      id: true,
      status: true,
      onboardingStage: true,
      sessionGapMin: true,
      trainingCompletedAt: true,
    },
  });

  if (!profile) {
    throw new NotFoundException({
      code: ErrorCode.NOT_FOUND,
      message: 'No instructor profile on this account',
    });
  }

  return {
    instructorId: profile.id,
    approved:
      profile.status === 'ACTIVE' && profile.onboardingStage === 'APPROVED',
    sessionGapMin: profile.sessionGapMin,
    trainingCompletedAt: profile.trainingCompletedAt,
  };
}

/**
 * Writes are gated on approval — *"once admin approved to trainer, then
 * trainer has to create its slots"* (client, 02-12-2026).
 *
 * Reads deliberately are not: page 67 is reachable from the profile hub while
 * the application is still pending, and a screen that 403s instead of drawing
 * its empty state reads as a broken app.
 *
 * Since 24-12-2026 the training questions must be passed too.
 */
export async function requireApproved(
  prisma: PrismaService,
  userId: string,
): Promise<string> {
  const caller = await resolveCaller(prisma, userId);

  if (!caller.approved) {
    throw new ForbiddenException({
      code: ErrorCode.ONBOARDING_INCOMPLETE,
      message: 'Your profile must be approved before you can set availability',
    });
  }

  await requireTrainingDone(prisma, caller.trainingCompletedAt);

  return caller.instructorId;
}
