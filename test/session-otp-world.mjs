/**
 * Two trainer-app worlds — a trainer and a customer each — for
 * `smoke-session-otp.mjs`, plus extra sessions on the first one's booking:
 * the states a deploy can meet, each on its own row because a session takes
 * only five wrong codes before it is locked.
 */
import { createWorld, removeWorld } from './trainer-app-fixture.mjs';

export const START = '1234';
export const END = '5678';

/** Today and later on `spare`, all with the Start OTP 1234. */
const EXTRA = {
  checkout: { status: 'ASSIGNED', checkOutOtp: END },
  guessed: { status: 'ASSIGNED', checkOutOtp: END },
  // In progress when the new version was deployed: no check-in row.
  running: { status: 'IN_PROGRESS', checkOutOtp: END },
  // Booked by the old version after the migration ran: no End OTP.
  uncoded: { status: 'CONFIRMED', checkOutOtp: null },
  flagged: { status: 'NO_SHOW_TEACHER', checkOutOtp: END },
  yesterday: { status: 'CONFIRMED', checkOutOtp: END, offset: -1 },
  other: { status: 'ASSIGNED', checkInOtp: '9021', checkOutOtp: '9022' },
  raced: { status: 'ASSIGNED', checkOutOtp: END },
};

export async function createOtpWorld(db, stamp) {
  const mine = await createWorld(db, stamp, `9${stamp}`);
  const theirs = await createWorld(db, `${stamp.slice(1)}7`, `8${stamp}`);

  const today = await db.bookingSession.findUnique({ where: { id: mine.sessionIds[2] } });
  const extra = {};
  let sequence = 20;

  for (const [name, { offset = 0, ...row }] of Object.entries(EXTRA)) {
    const sessionDate = new Date(today.sessionDate);
    sessionDate.setUTCDate(sessionDate.getUTCDate() + offset);
    sequence += 1;

    const made = await db.bookingSession.create({
      data: {
        bookingId: mine.bookingId,
        sequence,
        serviceId: today.serviceId,
        sessionDate,
        // Late in the day, so neither ten-minute cron acts mid-run.
        fromMinute: 22 * 60,
        toMinute: 23 * 60,
        durationMin: 60,
        addressId: today.addressId,
        instructorId: today.instructorId,
        sessionValue: 800,
        checkInOtp: START,
        ...row,
      },
    });
    extra[name] = made.id;
  }

  // The same reason: 07:30 today is already over for the no-show cron.
  await db.bookingSession.update({
    where: { id: today.id },
    data: { fromMinute: 22 * 60, toMinute: 23 * 60 },
  });

  return { mine, theirs, today: today.id, ...extra };
}

export async function removeOtpWorld(db, world) {
  await removeWorld(db, world.mine);
  await removeWorld(db, world.theirs);
}
