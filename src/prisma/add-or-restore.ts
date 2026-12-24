import type { Prisma } from '../generated/prisma/client';
import { isUniqueViolation } from '../common/errors/unique-violation';
import type { PrismaService } from './prisma.service';

type Tx = Prisma.TransactionClient;

export interface Saved<T> {
  row: T;
  /** The deleted row as it was, when one was brought back. */
  before?: T;
}

/** Runs `body` while no other request holds the same `key`. */
export function oneAtATime<R>(
  prisma: PrismaService,
  key: string,
  body: (tx: Tx) => Promise<R>,
  timeout = 10_000,
): Promise<R> {
  return prisma.$transaction(
    async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${key}, 0))`;
      return body(tx);
    },
    { timeout, maxWait: timeout },
  );
}

/**
 * Adds a row whose unique value may still be held by a soft-deleted one. The
 * unique index ignores `deletedAt`, so a plain insert fails there; the old row
 * is brought back with the new values instead.
 *
 * `find` must return a live row before a deleted one. Null means a live row
 * already has the value: the caller answers "already exists".
 */
export async function addOrRestore<T extends { id: string; deletedAt: Date | null }>(
  prisma: PrismaService,
  key: string,
  steps: {
    find: (tx: Tx) => Promise<T | null>;
    restore: (tx: Tx, id: string) => Promise<T>;
    create: (tx: Tx) => Promise<T>;
  },
): Promise<Saved<T> | null> {
  try {
    return await oneAtATime(prisma, key, async (tx) => {
      const held = await steps.find(tx);
      if (!held) return { row: await steps.create(tx) };
      if (!held.deletedAt) return null;
      return { row: await steps.restore(tx, held.id), before: held };
    });
  } catch (error) {
    // An edit elsewhere took the value between the look and the insert.
    if (isUniqueViolation(error)) return null;
    throw error;
  }
}
