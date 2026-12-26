/**
 * Corrects the payment status of bookings refunded before 24-12-2026, when a
 * refund never changed it and every one still said PAID.
 *
 *   npm run fix:refund-status              # dry run: says what would change
 *   npm run fix:refund-status -- --write   # changes it
 *
 * Only `bookings.payment_status` is written, and only between PAID,
 * PARTIALLY_REFUNDED and REFUNDED, by the rule in `payment/refund-status.ts`:
 * the COMPLETED refunds against `payable`. No money moves. A second run finds
 * nothing to do.
 *
 * It also lists, and never changes, the paid bookings an admin or a trainer
 * ended with no refund at all. Their money is still owed.
 */
const { PrismaClient } = await import('../dist/generated/prisma/client.js');
const { PrismaPg } = await import('@prisma/adapter-pg');

const write = process.argv.includes('--write');
const db = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),
});

const wrong = () => db.$queryRaw`
  SELECT b.id, b.code, b.payable::text, r.refunded::text,
         b.payment_status::text AS now,
         CASE WHEN r.refunded >= b.payable THEN 'REFUNDED'
              ELSE 'PARTIALLY_REFUNDED' END AS should_be
  FROM bookings b
  JOIN (SELECT booking_id, sum(amount) AS refunded FROM refunds
        WHERE status = 'COMPLETED' GROUP BY booking_id) r ON r.booking_id = b.id
  WHERE b.payment_status IN ('PAID', 'PARTIALLY_REFUNDED', 'REFUNDED')
    AND r.refunded > 0
    AND b.payment_status::text <> CASE WHEN r.refunded >= b.payable
          THEN 'REFUNDED' ELSE 'PARTIALLY_REFUNDED' END
  ORDER BY b.created_at`;

const owed = () => db.$queryRaw`
  SELECT b.code, b.payable::text, count(*)::int AS sessions
  FROM bookings b
  JOIN booking_sessions s ON s.booking_id = b.id
  WHERE b.payment_status IN ('PAID', 'PARTIALLY_REFUNDED', 'REFUNDED')
    AND s.status IN ('CANCELLED_BY_ADMIN', 'CANCELLED_BY_TEACHER', 'NO_SHOW_TEACHER')
    AND s.session_value > 0
    -- A payment that came too late is refunded whole, on no session.
    AND NOT EXISTS (SELECT 1 FROM refunds r WHERE (r.session_id = s.id OR (r.booking_id = b.id AND r.session_id IS NULL))
                    AND r.status NOT IN ('FAILED', 'REJECTED'))
  GROUP BY b.id ORDER BY b.created_at`;

try {
  const rows = await wrong();
  for (const row of rows) {
    console.log(`${row.code}: refunded ${row.refunded} of ${row.payable}, ${row.now} -> ${row.should_be}`);
  }

  let changed = 0;
  for (const row of write ? rows : []) {
    // The refunds are added up again under the lock a refund takes, so one
    // made since the list was read is not lost.
    changed += await db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM bookings WHERE id = ${row.id}::uuid FOR NO KEY UPDATE`;
      return tx.$executeRaw`
        UPDATE bookings b
        SET payment_status = (CASE WHEN r.refunded >= b.payable
              THEN 'REFUNDED' ELSE 'PARTIALLY_REFUNDED' END)::"PaymentStatus"
        FROM (SELECT sum(amount) AS refunded FROM refunds
              WHERE booking_id = ${row.id}::uuid AND status = 'COMPLETED') r
        WHERE b.id = ${row.id}::uuid AND r.refunded > 0
          AND b.payment_status IN ('PAID', 'PARTIALLY_REFUNDED', 'REFUNDED')`;
    });
  }
  console.log(write ? `${changed} booking(s) corrected` : `dry run: ${rows.length} booking(s) to correct, nothing written`);

  const left = await owed();
  console.log(`\n${left.length} paid booking(s) cancelled or missed with no refund, not touched here:`);
  for (const row of left) console.log(`  ${row.code}: ${row.sessions} session(s), paid ${row.payable}`);
} finally {
  await db.$disconnect();
}
