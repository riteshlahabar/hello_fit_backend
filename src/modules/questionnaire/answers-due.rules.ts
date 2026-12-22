/**
 * The bookings with after-booking questions still to answer. Only a booking
 * that was asked health questions counts: the other ways to book ask none, on
 * the client's word (15-12-2026), so it must hold at least one answer. Pure.
 */
export function bookingsStillToAnswer(
  afterBookingIds: string[],
  answered: { bookingId: string; questionId: string }[],
): Set<string> {
  const byBooking = new Map<string, Set<string>>();
  for (const { bookingId, questionId } of answered) {
    const ids = byBooking.get(bookingId) ?? new Set<string>();
    byBooking.set(bookingId, ids.add(questionId));
  }

  return new Set(
    [...byBooking]
      .filter(([, ids]) => afterBookingIds.some((id) => !ids.has(id)))
      .map(([bookingId]) => bookingId),
  );
}
