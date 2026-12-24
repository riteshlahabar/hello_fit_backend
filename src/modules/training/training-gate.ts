import { ForbiddenException } from '@nestjs/common';
import { ErrorCode } from '../../common/errors/error-codes';
import type { PrismaService } from '../../prisma/prisma.service';

/** The questions a trainer is asked today. One definition for every reader. */
export const ACTIVE_TRAINING = { isActive: true, deletedAt: null } as const;

/**
 * Refuses an approved trainer who still owes the training (client,
 * 24-12-2026). Called by `requireApproved`, the one door every trainer-side
 * availability write goes through.
 *
 * With no active question there is nothing to complete, so it lets them
 * through: an empty list must not lock every new trainer out.
 */
export async function requireTrainingDone(
  prisma: PrismaService,
  trainingCompletedAt: Date | null,
): Promise<void> {
  if (trainingCompletedAt) return;

  const pending = await prisma.trainingQuestion.count({
    where: ACTIVE_TRAINING,
  });
  if (pending === 0) return;

  throw new ForbiddenException({
    code: ErrorCode.TRAINING_INCOMPLETE,
    message: 'Complete your training to add your availability.',
  });
}
