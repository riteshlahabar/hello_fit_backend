import { istWallClock } from '../../common/dates/timezone';
import type { Prisma } from '../../generated/prisma/client';
import { holdLock } from '../../prisma/advisory-lock';

/**
 * Numbered sequentially per financial year (April to March in India), which
 * is what GST filing expects: HF/2026-27/000123.
 *
 * One above the highest in use. The lock is held until the invoice is
 * committed, so a payment settling at the same moment gets the next number.
 */
export async function nextInvoiceNumber(
  tx: Prisma.TransactionClient,
  now = new Date(),
): Promise<string> {
  await holdLock(tx, 'invoice-number');

  const prefix = `HF/${financialYearOf(now)}/`;
  const [{ last }] = await tx.$queryRaw<[{ last: number }]>`
    SELECT coalesce(max(split_part(invoice_no, '/', 3)::bigint), 0)::float8 AS last
    FROM invoices
    WHERE starts_with(invoice_no, ${prefix}) AND split_part(invoice_no, '/', 3) ~ '^[0-9]+$'`;

  return `${prefix}${String(last + 1).padStart(6, '0')}`;
}

/**
 * April-to-March year, e.g. "2026-27".
 *
 * Read in IST, not the server's zone: the Indian financial year turns at
 * midnight on 1 April **in India**, and an invoice raised at 02:00 IST on
 * 01-04 would otherwise be numbered into the year that had just ended.
 */
export function financialYearOf(now: Date): string {
  const ist = istWallClock(now);
  const year = ist.getUTCFullYear();
  const startYear = ist.getUTCMonth() >= 3 ? year : year - 1;
  return `${startYear}-${String((startYear + 1) % 100).padStart(2, '0')}`;
}
