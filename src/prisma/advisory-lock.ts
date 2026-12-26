import type { Prisma } from '../generated/prisma/client';

/**
 * Waits until no other transaction holds the same `key`, then holds it to the
 * end of this one. Whatever is read **after** it sees all the last holder wrote.
 */
export async function holdLock(
  tx: Prisma.TransactionClient,
  key: string,
): Promise<void> {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${key}, 0))`;
}

/**
 * For a transaction that queues on a lock. Prisma's own limits (2 s for a
 * connection, 5 s in all) would turn a busy minute into errors.
 */
export const QUEUED_TRANSACTION = { maxWait: 10_000, timeout: 15_000 };
