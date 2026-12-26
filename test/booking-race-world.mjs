/** Extra trainers for `smoke-booking-races.mjs`: each approved for the world's service, with the same hours. */
import { day } from './smoke-harness.mjs';

const utc = (offset) => new Date(`${day(offset)}T00:00:00.000Z`);
const RANGE = '11111111-1111-4111-8111-111111111116';

export async function addTrainers(db, w, stamp, count) {
  const trainers = [];
  for (let n = 0; n < count; n += 1) {
    const user = await db.user.create({
      data: { mobile: `5${n}${stamp.slice(-8)}`, status: 'ACTIVE', roles: ['INSTRUCTOR'] },
    });
    const trainer = await db.instructorProfile.create({
      data: {
        userId: user.id, name: `Smoke Racer ${n}`, status: 'ACTIVE', kycStatus: 'VERIFIED',
        registeredAt: new Date(), onboardingStage: 'APPROVED', trainingCompletedAt: new Date(),
        instructorServices: { create: { serviceId: w.serviceId, isActive: true, approvedAt: new Date() } },
        instructorServiceAreas: { create: { areaId: w.areaId } },
        availabilityRules: {
          create: [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({
            rangeId: RANGE, weekday, startMinute: 720, endMinute: 900, effectiveFrom: utc(1), effectiveTo: utc(9),
          })),
        },
      },
    });
    trainers.push({ id: trainer.id, userId: user.id });
  }
  return trainers;
}

/** The trainers and what the bookings hung on them; the bookings themselves go with the world. */
export async function removeTrainers(db, trainers, bookingIds) {
  const ids = trainers.map((t) => t.id);
  const mine = { instructorId: { in: ids } };
  await db.assignment.deleteMany({ where: { session: { bookingId: { in: bookingIds } } } });
  await db.bookingSession.updateMany({ where: mine, data: { instructorId: null } });
  for (const table of ['availabilityRule', 'instructorServiceArea', 'instructorService']) await db[table].deleteMany({ where: mine });
  await db.instructorProfile.deleteMany({ where: { id: { in: ids } } });
  await db.user.deleteMany({ where: { id: { in: trainers.map((t) => t.userId) } } });
}
