/** The Prisma client the smoke harness lends a suite, for `smoke-harness.mjs`. */

/** Prisma client for fixtures and teardown; always disconnects. A suite that
 * leaves rows behind makes the next run's counts wrong. */
export async function cleanup(body) {
  const { PrismaClient } = await import('../dist/generated/prisma/client.js');
  const { PrismaPg } = await import('@prisma/adapter-pg');

  const db = new PrismaClient({
    adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),
  });

  try {
    return await body(db);
  } finally {
    await db.$disconnect();
  }
}
