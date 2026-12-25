/** One completed session with its earning, for `payout-fixture.mjs`. */

/** Calendar-day helper: a @db.Date column truncates in UTC. */
export function calendarDay(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

/** Binds the seeder to the fixture's rows; `created` collects what to tear down. */
export function earningSeeder({ prisma, created, customer, service, address, instructor }) {
  /**
   * Creates one completed session with an earning in the given state.
   * `sessionDate` decides which payout cycle it falls into, which is the
   * whole point of the cycle tests.
   */
  return async ({
    sessionDate,
    sessionValue = 1000,
    commissionPercent = 25,
    status = 'PAYABLE',
    payableFrom = null,
    deductions = 0,
  }) => {
    const commissionAmount = (sessionValue * commissionPercent) / 100;
    const netAmount = sessionValue - commissionAmount - deductions;

    const booking = await prisma.booking.create({
      data: {
        code: `SMK${String(Date.now()).slice(-8)}${Math.floor(Math.random() * 100)}`,
        customerId: customer.id,
        serviceId: service.id,
        addressId: address.id,
        grossAmount: sessionValue,
        payable: sessionValue,
        paymentStatus: 'PAID',
      },
      select: { id: true },
    });
    created.bookingIds.push(booking.id);

    const session = await prisma.bookingSession.create({
      data: {
        bookingId: booking.id,
        serviceId: service.id,
        sessionDate: calendarDay(sessionDate),
        fromMinute: 7 * 60,
        toMinute: 8 * 60,
        durationMin: 60,
        addressId: address.id,
        instructorId: instructor.id,
        status: 'COMPLETED',
        sessionValue,
        completedAt: new Date(),
      },
      select: { id: true },
    });

    return prisma.earning.create({
      data: {
        sessionId: session.id,
        instructorId: instructor.id,
        sessionValue,
        commissionAmount,
        deductions,
        netAmount,
        status,
        payableFrom,
      },
      select: { id: true, netAmount: true, status: true },
    });
  };
}
