/**
 * What the customer really paid for each session of a booking: the base of
 * every refund (client, 24-12-2026).
 *
 * It is the session's share of `Booking.payable`, the money that was taken, so
 * the coupon is already off it and the add-ons and the GST are already in it.
 * `BookingSession.sessionValue` is neither: it is the price before coupon and
 * GST, and the trainer earns on it. Here it only says how the total divides.
 */

export const toPaise = (rupees: number): number => Math.round(rupees * 100);
export const toRupees = (paise: number): number => paise / 100;

/**
 * Splits `paid` over the sessions in proportion to their value, in whole paise.
 *
 * Every share is rounded down and the paise left over go on the first session
 * that costs anything, so the shares add up to `paid` exactly. A free session
 * gets nothing, unless they are all free and only add-ons were paid for.
 */
export function paidShares(sessionValues: number[], paid: number): number[] {
  const total = Math.max(toPaise(paid), 0);
  const values = sessionValues.map((value) => Math.max(toPaise(value), 0));
  const weights = values.some((value) => value > 0) ? values : values.map(() => 1);
  const whole = weights.reduce((sum, weight) => sum + weight, 0);
  if (total === 0 || whole === 0) return values.map(() => 0);

  // BigInt: paise times paise can pass what a number holds exactly.
  const shares = weights.map((weight) =>
    Number((BigInt(total) * BigInt(weight)) / BigInt(whole)),
  );
  const leftOver = total - shares.reduce((sum, share) => sum + share, 0);
  shares[weights.findIndex((weight) => weight > 0)] += leftOver;

  return shares.map(toRupees);
}

export interface PaidBooking {
  payable: unknown;
  /** Every session of the booking, in sequence order. */
  sessions: Array<{ id: string; sessionValue: unknown }>;
}

/** One session's share of what was paid. 0 for a session of another booking. */
export function paidForSession(sessionId: string, booking: PaidBooking): number {
  const index = booking.sessions.findIndex((row) => row.id === sessionId);
  if (index === -1) return 0;

  return paidShares(
    booking.sessions.map((row) => Number(row.sessionValue)),
    Number(booking.payable),
  )[index];
}
