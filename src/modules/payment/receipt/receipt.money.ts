/** Anything a stored amount arrives as: a Prisma `Decimal`, or a number out of
 * the `taxBreakup` JSON. */
export type StoredAmount = { toFixed(places: number): string };

/**
 * `123456.5` → `₹1,23,456.50`.
 *
 * Works on the digits, never on a float: the figure printed is the figure in
 * the column.
 */
export function rupees(amount: StoredAmount): string {
  const [whole, paise] = amount.toFixed(2).split('.');
  const negative = whole.startsWith('-');
  const digits = negative ? whole.slice(1) : whole;

  // Indian grouping: the last three digits, then twos.
  const grouped = digits.replace(/\B(?=(\d{2})*\d{3}$)/g, ',');
  return `${negative ? '-' : ''}₹${grouped}.${paise}`;
}

export const isZero = (amount: StoredAmount): boolean =>
  /^-?0\.00$/.test(amount.toFixed(2));
