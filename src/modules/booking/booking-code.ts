import type { Prisma } from '../../generated/prisma/client';
import { holdLock } from '../../prisma/advisory-lock';

/**
 * The next human-quotable code (HF-000123), one above the highest in use. The
 * lock is held until the booking is committed, so the next booking counts it.
 */
export async function nextBookingCode(
  tx: Prisma.TransactionClient,
): Promise<string> {
  await holdLock(tx, 'booking-code');

  const [{ last }] = await tx.$queryRaw<[{ last: number }]>`
    SELECT coalesce(max(substring(code FROM 4)::bigint), 0)::float8 AS last
    FROM bookings WHERE code ~ '^HF-[0-9]+$'`;

  return `HF-${String(last + 1).padStart(6, '0')}`;
}
