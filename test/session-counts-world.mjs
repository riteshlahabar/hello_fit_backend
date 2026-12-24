/**
 * Extra bookings for `smoke-booking-session-counts.mjs`, hung on the trainer
 * and customer `trainer-app-fixture.mjs` makes: one booking per case the
 * counts have to get right. `days` are offsets from today.
 */
const day = (offset) => {
  const d = new Date();
  d.setUTCHours(0, 0, 0, 0);
  d.setUTCDate(d.getUTCDate() + offset);
  return d;
};

const DONE = 'COMPLETED';
const OPEN = 'ASSIGNED';

/** Open ones are ahead, one in progress is today's, finished ones are past. */
const offsetOf = (status, index) => {
  if (status === 'IN_PROGRESS') return 0;
  return [OPEN, 'RESCHEDULE_REQUESTED'].includes(status) ? index + 1 : index - 8;
};

/** name -> the session statuses, in sequence order. */
export const CASES = {
  ONE: [OPEN],
  ONEDONE: [DONE],
  SIX: [DONE, DONE, OPEN, OPEN, OPEN, OPEN],
  ALLDONE: [DONE, DONE, DONE],
  SOMECXL: [DONE, 'CANCELLED_BY_CUSTOMER', OPEN, OPEN],
  DONECXL: [DONE, DONE, 'NO_SHOW_CUSTOMER'],
  ALLCXL: ['CANCELLED_BY_CUSTOMER', 'CANCELLED_BY_ADMIN'],
  MOVED: [DONE, 'RESCHEDULE_REQUESTED'],
  LIVE: [DONE, 'IN_PROGRESS', OPEN],
  // The second session has left this trainer, so it is no part of his card.
  SPLIT: [DONE, 'REASSIGNMENT_NEEDED'],
};

export async function addCases(db, made, stamp) {
  const ids = {};

  for (const [name, statuses] of Object.entries(CASES)) {
    const booking = await db.booking.create({
      data: {
        code: `SC${stamp}${name}`.slice(0, 20),
        customerId: made.customerId,
        serviceId: made.serviceId,
        addressId: made.addressId,
        type: statuses.length > 1 ? 'PACKAGE' : 'SINGLE',
        sessionCount: statuses.length,
        grossAmount: 800 * statuses.length,
        payable: 800 * statuses.length,
        paymentStatus: 'PAID',
        sessions: {
          create: statuses.map((status, index) => ({
            sequence: index + 1,
            serviceId: made.serviceId,
            sessionDate: day(offsetOf(status, index)),
            fromMinute: 420,
            toMinute: 480,
            durationMin: 60,
            addressId: made.addressId,
            instructorId: status === 'REASSIGNMENT_NEEDED' ? null : made.trainerId,
            status,
            sessionValue: 800,
            checkInOtp: '1234',
          })),
        },
      },
    });
    ids[name] = booking.id;
  }

  return ids;
}

export async function removeCases(db, ids) {
  const bookingId = { in: Object.values(ids) };
  await db.bookingSession.deleteMany({ where: { bookingId } });
  await db.booking.deleteMany({ where: { id: bookingId } });
}
