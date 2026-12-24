import { ForbiddenException } from '@nestjs/common';
import { ErrorCode } from '../errors/error-codes';
import { rowErrors, type RowError } from './tabular-reader';

export interface ImportPlan<R, E> {
  add: R[];
  update: { existing: E; row: R }[];
  /** Rows already stored exactly as the file has them. */
  skipped: number;
  /** File rows that repeat a question another row has already taken. */
  repeats: RowError[];
}

export const spacedText = (text: string): string =>
  text.trim().replace(/\s+/g, ' ');

/** One question's text as compared: case and spacing do not make a new one. */
export const sameText = (text: string): string => spacedText(text).toLowerCase();

/**
 * Sorts the rows of an import into add, update and skip.
 *
 * Rows and stored records with the same key are paired one to one, equal pairs
 * first, so a list that already holds a question twice is not doubled again.
 * A file row left without a partner is new, unless its key was used already:
 * then the file itself repeats it, and that is an error naming the row.
 */
export function planImport<R extends { row: number }, E>(
  rows: R[],
  existing: E[],
  how: {
    field: string;
    rowKey: (row: R) => string;
    existingKey: (record: E) => string;
    /** True when importing `row` over `record` would change nothing. */
    unchanged: (record: E, row: R) => boolean;
  },
): ImportPlan<R, E> {
  const free = new Map<string, E[]>();
  for (const record of existing) {
    const key = how.existingKey(record);
    free.set(key, [...(free.get(key) ?? []), record]);
  }

  const plan: ImportPlan<R, E> = { add: [], update: [], skipped: 0, repeats: [] };
  const usedBy = new Map<string, number>();
  const rest: R[] = [];

  for (const row of rows) {
    const key = how.rowKey(row);
    const same = free.get(key)?.findIndex((record) => how.unchanged(record, row)) ?? -1;
    if (same < 0) {
      rest.push(row);
      continue;
    }
    free.get(key)!.splice(same, 1);
    usedBy.set(key, Math.min(row.row, usedBy.get(key) ?? row.row));
    plan.skipped += 1;
  }

  for (const row of rest) {
    const key = how.rowKey(row);
    const record = free.get(key)?.shift();
    const first = usedBy.get(key);
    if (record) plan.update.push({ existing: record, row });
    else if (first === undefined) plan.add.push(row);
    else {
      plan.repeats.push({
        row: row.row,
        field: how.field,
        message: `The same question is already in row ${first}`,
      });
    }
    usedBy.set(key, first ?? row.row);
  }
  return plan;
}

/**
 * Stops an import that repeats a question, or that would change stored ones
 * for a caller who may only add: the import route itself asks for "create".
 */
export function assertImportable(
  plan: Pick<ImportPlan<unknown, unknown>, 'update' | 'repeats'>,
  mayEdit: boolean,
): void {
  if (plan.repeats.length) throw rowErrors(plan.repeats);
  const changes = plan.update.length;
  if (changes && !mayEdit) {
    throw new ForbiddenException({
      code: ErrorCode.FORBIDDEN,
      message: `${changes} question${changes === 1 ? '' : 's'} in this file would change one that is already there. You can only add new questions.`,
    });
  }
}

export interface ImportCounts {
  added: number;
  updated: number;
  skipped: number;
}

/** "2 added, 1 updated, 9 skipped (no change)". */
export const importSummary = ({ added, updated, skipped }: ImportCounts): string =>
  `${added} added, ${updated} updated, ${skipped} skipped${skipped ? ' (no change)' : ''}`;
