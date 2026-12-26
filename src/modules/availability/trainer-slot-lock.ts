import type { Prisma } from '../../generated/prisma/client';
import { holdLock } from '../../prisma/advisory-lock';

/**
 * One writer at a time on a trainer's sessions. Everything that gives a
 * trainer a session takes this first, then checks the time is free, then
 * writes: checked before the lock, two customers both find it free.
 */
export const lockTrainerSlots = (
  tx: Prisma.TransactionClient,
  instructorId: string,
): Promise<void> => holdLock(tx, `trainer-slots:${instructorId}`);
