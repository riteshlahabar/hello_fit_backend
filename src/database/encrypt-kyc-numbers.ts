/**
 * Encrypts the bank account and document numbers that were stored before
 * 24-12-2026. Separate from the migration because it needs the key.
 *
 *   npm run kyc:encrypt             # dry run: counts only, changes nothing
 *   npm run kyc:encrypt -- --write  # encrypts
 *
 * Runs from `dist/`, like the seed. Repeatable: rows already encrypted are
 * skipped, and an interrupted run carries on where it stopped. Prints counts,
 * never a number.
 */
import 'dotenv/config';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../generated/prisma/client';
import {
  decryptField,
  encryptedField,
  encryptField,
  isEncrypted,
  parseFieldKey,
} from '../common/crypto/field-cipher';

const BATCH = 200;
const write = process.argv.includes('--write');

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),
});

interface NumberRow {
  id: string;
  field: string;
  value: string;
  updatedAt: Date;
}

/** One encrypted column: how to page through it and how to change one row. */
interface Column {
  label: string;
  page(after?: string): Promise<NumberRow[]>;
  /** Only while the row still holds `row.value` — a save in between wins. */
  replace(row: NumberRow, value: string): Promise<{ count: number }>;
}

const paging = (after?: string) => ({
  orderBy: { id: 'asc' as const },
  take: BATCH,
  ...(after && { cursor: { id: after }, skip: 1 }),
});

const COLUMNS: Column[] = [
  {
    label: 'Bank account numbers',
    async page(after) {
      const rows = await prisma.instructorBankAccount.findMany({
        where: { accountNumber: { not: null } },
        ...paging(after),
      });
      return rows.map((r) => ({
        id: r.id,
        field: encryptedField.bankAccountNumber(r.instructorId),
        value: r.accountNumber ?? '',
        updatedAt: r.updatedAt,
      }));
    },
    replace: (row, accountNumber) =>
      prisma.instructorBankAccount.updateMany({
        where: { id: row.id, accountNumber: row.value },
        data: { accountNumber, updatedAt: row.updatedAt },
      }),
  },
  {
    // Deleted and replaced documents included: their numbers are still stored.
    label: 'Document numbers',
    async page(after) {
      const rows = await prisma.document.findMany({
        where: { number: { not: null } },
        select: { id: true, number: true, updatedAt: true },
        ...paging(after),
      });
      return rows.map((r) => ({
        id: r.id,
        field: encryptedField.documentNumber(r.id),
        value: r.number ?? '',
        updatedAt: r.updatedAt,
      }));
    },
    replace: (row, number) =>
      prisma.document.updateMany({
        where: { id: row.id, number: row.value },
        data: { number, updatedAt: row.updatedAt },
      }),
  },
];

async function eachRow(
  column: Column,
  visit: (row: NumberRow) => Promise<void> | void,
) {
  let after: string | undefined;
  for (;;) {
    const rows = await column.page(after);
    for (const row of rows) await visit(row);
    if (rows.length < BATCH) return;
    after = rows[rows.length - 1].id;
  }
}

/** Counts, and proves this key opens what is already encrypted. */
async function survey(column: Column, key: Buffer) {
  const counts = { plain: 0, encrypted: 0, unreadable: 0 };
  await eachRow(column, (row) => {
    if (!row.value) return;
    if (!isEncrypted(row.value)) {
      counts.plain += 1;
      return;
    }
    counts.encrypted += 1;
    try {
      decryptField(key, row.value, row.field);
    } catch {
      counts.unreadable += 1;
    }
  });
  console.log(
    `${column.label}: ${counts.plain} plain, ${counts.encrypted} already encrypted, ${counts.unreadable} not readable with this key`,
  );
  return counts;
}

async function encryptColumn(column: Column, key: Buffer) {
  let done = 0;
  let changed = 0;
  await eachRow(column, async (row) => {
    if (!row.value || isEncrypted(row.value)) return;
    const value = encryptField(key, row.value, row.field);
    const { count } = await column.replace(row, value);
    if (count === 1) done += 1;
    else changed += 1;
  });
  console.log(
    `${column.label}: ${done} encrypted now, ${changed} changed by someone during the run`,
  );
}

async function main() {
  const key = parseFieldKey(process.env.FIELD_ENCRYPTION_KEY ?? '');

  let unreadable = 0;
  for (const column of COLUMNS) {
    unreadable += (await survey(column, key)).unreadable;
  }
  if (unreadable > 0) {
    // Going on would leave one table under two keys.
    throw new Error('Stopped: some numbers were encrypted with another key');
  }

  if (!write) {
    console.log('Dry run: nothing changed. Add --write to encrypt.');
    return;
  }
  for (const column of COLUMNS) await encryptColumn(column, key);
}

main()
  .catch((error: unknown) => {
    // A Prisma error prints the query, and the query holds the number.
    const known = error instanceof Error && error.constructor === Error;
    console.error(
      'Encryption failed:',
      known ? error.message : ((error as { name?: string }).name ?? 'unknown'),
    );
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
