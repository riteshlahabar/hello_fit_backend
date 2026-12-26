/**
 * `trainer-app-fixture`'s trainer and customer with extra completed sessions,
 * for `smoke-review-standing.mjs` and `smoke-review-window.mjs`.
 */
import { createWorld, removeWorld } from './trainer-app-fixture.mjs';

/** A world with no sessions of its own: each suite adds what it needs. */
export async function createReviewedWorld(db, stamp) {
  const world = await createWorld(db, stamp, `9${stamp}`);
  const customer = await db.user.findUnique({ where: { id: world.customerUserId } });
  return { ...world, customerMobile: customer.mobile, sequence: 100 };
}

/** `count` completed sessions, `completedAt(n)` each; answers their ids in order. */
export async function addCompleted(db, world, count, completedAt = () => new Date()) {
  const rows = Array.from({ length: count }, (_, n) => ({
    id: crypto.randomUUID(),
    bookingId: world.bookingId,
    sequence: (world.sequence += 1),
    serviceId: world.serviceId,
    addressId: world.addressId,
    instructorId: world.trainerId,
    sessionDate: new Date(new Date().setUTCHours(0, 0, 0, 0)),
    fromMinute: 420,
    toMinute: 480,
    durationMin: 60,
    sessionValue: 800,
    status: 'COMPLETED',
    completedAt: completedAt(n),
  }));
  await db.bookingSession.createMany({ data: rows });
  return rows.map((row) => row.id);
}

export async function removeReviewedWorld(db, world) {
  const users = [world.trainerUserId, world.customerUserId];
  await db.trustEvent.deleteMany({ where: { customerId: world.customerId } });
  await db.review.deleteMany({ where: { bookingId: world.bookingId } });
  await db.ratingAggregate.deleteMany({ where: { subjectId: { in: [world.trainerId, world.customerId] } } });
  await db.refreshToken.deleteMany({ where: { userId: { in: users } } });
  await db.otpRequest.deleteMany({ where: { mobile: { in: [world.mobile, world.customerMobile] } } });
  await removeWorld(db, world);
}
