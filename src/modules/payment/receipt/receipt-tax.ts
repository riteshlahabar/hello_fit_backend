import type { Prisma } from '../../../generated/prisma/client';
import { isZero, rupees, type StoredAmount } from './receipt.money';
import type { MoneyLine } from './receipt.view';

interface TaxPart {
  type: string;
  percent?: number;
  amount: number;
}

/** What `InvoiceService` writes: `[{ type, percent, amount }]`. */
const isTaxPart = (value: unknown): value is TaxPart => {
  const part = value as TaxPart | null;
  return typeof part?.type === 'string' && typeof part.amount === 'number';
};

/**
 * The invoice's own tax split. A row without one still shows the tax that was
 * charged, as the single figure on the booking.
 */
export function taxLines(
  breakup: Prisma.JsonValue,
  tax: StoredAmount,
): MoneyLine[] {
  const parts: unknown[] = Array.isArray(breakup) ? breakup : [];

  if (parts.length > 0 && parts.every(isTaxPart)) {
    return parts
      .filter((part) => !isZero(part.amount))
      .map((part) => ({
        label:
          part.percent === undefined
            ? part.type
            : `${part.type} ${part.percent}%`,
        amount: rupees(part.amount),
      }));
  }

  return isZero(tax) ? [] : [{ label: 'Tax', amount: rupees(tax) }];
}
