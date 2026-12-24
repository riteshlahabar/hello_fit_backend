/**
 * What the customer really paid for each session of a booking, for refunds.
 *
 * `BookingSession.sessionValue` is the price before the coupon and stays that
 * way: the trainer earns on it. A coupon lowers what the customer paid, so a
 * refund has to be worked out on less (client, 24-12-2026: coupon money is
 * never refunded). The figure is derived from `Booking.discount`, so a booking
 * made before this rule refunds correctly too.
 */

const toPaise = (rupees: number): number => Math.round(rupees * 100);
const toRupees = (paise: number): number => paise / 100;

/**
 * Spreads `discount` over the sessions in proportion to their value, in paise.
 *
 * Each share is the difference between two rounded-down running totals, so the
 * shares add up to the discount exactly and none is larger than its session.
 * A free session (value 0) gets none. A discount above the sessions' total,
 * possible when add-ons were discounted too, stops at that total.
 */
export function discountShares(
  sessionValues: number[],
  discount: number,
): number[] {
  const values = sessionValues.map(toPaise);
  const total = values.reduce((sum, value) => sum + value, 0);
  if (total <= 0) return values.map(() => 0);

  const spread = BigInt(Math.min(Math.max(toPaise(discount), 0), total));
  const upTo = (running: number): number =>
    Number((spread * BigInt(running)) / BigInt(total));

  let running = 0;
  return values.map((value) => {
    const before = upTo(running);
    running += value;
    return toRupees(upTo(running) - before);
  });
}

/** One session's value less its share of the discount: what a refund is on. */
export function paidSessionValue(
  sessionId: string,
  booking: {
    discount: unknown;
    /** Every session of the booking, in sequence order. */
    sessions: Array<{ id: string; sessionValue: unknown }>;
  },
): number {
  const values = booking.sessions.map((row) => Number(row.sessionValue));
  const index = booking.sessions.findIndex((row) => row.id === sessionId);
  if (index === -1) return 0;

  const share = discountShares(values, Number(booking.discount))[index];
  return toRupees(toPaise(values[index]) - toPaise(share));
}
