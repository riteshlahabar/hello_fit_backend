/**
 * The world `smoke-session-gap.mjs` runs in: `trainer-app-fixture`'s approved
 * trainer and customer, plus published hours — one long slot 12:00-15:00 and
 * three short ones, 08:30-09:30 and the touching pair 17:00-18:00, 18:00-19:00.
 */
import { createWorld, removeWorld } from './trainer-app-fixture.mjs';
import { day } from './smoke-harness.mjs';

const utc = (offset) => new Date(`${day(offset)}T00:00:00.000Z`);
const SLOTS = [[510, 570], [720, 900], [1020, 1080], [1080, 1140]];

export async function createGapWorld(db, stamp) {
  const startedAt = new Date();
  const world = await createWorld(db, stamp, `9${stamp}`);
  const customer = await db.user.findUnique({ where: { id: world.customerUserId } });

  await db.availabilityRule.createMany({
    data: [0, 1, 2, 3, 4, 5, 6].flatMap((weekday) =>
      SLOTS.map(([startMinute, endMinute]) => ({
        instructorId: world.trainerId,
        rangeId: '11111111-1111-4111-8111-111111111115',
        weekday,
        startMinute,
        endMinute,
        effectiveFrom: utc(1),
        effectiveTo: utc(9),
      }))),
  });

  return { ...world, startedAt, customerMobile: customer.mobile };
}

/** Everything the suite made, children first; answers how many users are left. */
export async function removeGapWorld(db, world, bookingIds) {
  const users = [world.trainerUserId, world.customerUserId];

  // Every admin is told of an assignment, and those rows name no booking.
  await db.inAppNotification.deleteMany({
    where: { adminUserId: { not: null }, createdAt: { gte: world.startedAt }, body: { startsWith: 'Smoke Trainer assigned' } },
  });

  for (const bookingId of bookingIds.filter(Boolean)) {
    await db.assignment.deleteMany({ where: { session: { bookingId } } });
    await db.bookingStatusHistory.deleteMany({ where: { bookingId } });
    await db.bookingSession.deleteMany({ where: { bookingId } });
    await db.booking.deleteMany({ where: { id: bookingId } });
  }
  await db.availabilityRule.deleteMany({ where: { instructorId: world.trainerId } });
  await db.walletTransaction.deleteMany({ where: { account: { customerId: world.customerId } } });
  await db.walletAccount.deleteMany({ where: { customerId: world.customerId } });
  await db.refreshToken.deleteMany({ where: { userId: { in: users } } });
  await db.otpRequest.deleteMany({ where: { mobile: { in: [world.mobile, world.customerMobile] } } });
  await removeWorld(db, world);

  return db.user.count({ where: { id: { in: users } } });
}
