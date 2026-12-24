/**
 * Completed, reviewable sessions for one customer and one throwaway trainer,
 * for the home page review suite. The trainer's side of every session is
 * already submitted, with a private note, so the customer's review publishes
 * the moment it is sent, and the note is there to leak if anything leaks it.
 */
import { createProvider, removeProvider } from './provider-search-fixture.mjs';

export const PRIVATE_NOTE = 'PRIVATE-NOTE-never-leaves-the-admin';

export async function createReviewWorld(db, { mobile, name, sessions }) {
  const stamp = String(Date.now()).slice(-6);
  const trainer = await createProvider(db, stamp);
  const user = await db.user.findFirstOrThrow({ where: { mobile } });
  const customer = await db.customerProfile.findFirstOrThrow({ where: { userId: user.id } });
  await db.customerProfile.update({ where: { id: customer.id }, data: { name } });

  const address = await db.address.create({
    data: { customerId: customer.id, label: 'Home', line1: 'Fixture Lane', pincode: '411045' },
  });
  const booking = await db.booking.create({
    data: {
      code: `HF-HOMERV-${stamp}`,
      customerId: customer.id,
      serviceId: trainer.serviceId,
      addressId: address.id,
      grossAmount: 900,
      payable: 900,
      paymentStatus: 'PAID',
    },
  });

  const sessionIds = [];
  for (let i = 0; i < sessions; i += 1) {
    const session = await db.bookingSession.create({
      data: {
        sequence: i + 1,
        bookingId: booking.id,
        serviceId: trainer.serviceId,
        addressId: address.id,
        instructorId: trainer.providerId,
        sessionDate: new Date(),
        fromMinute: 420 + i * 60,
        toMinute: 480 + i * 60,
        durationMin: 60,
        sessionValue: 900,
        status: 'COMPLETED',
        completedAt: new Date(),
      },
    });
    await db.review.create({
      data: {
        sessionId: session.id,
        bookingId: booking.id,
        authorType: 'INSTRUCTOR',
        authorId: trainer.providerId,
        subjectType: 'CUSTOMER',
        subjectId: customer.id,
        direction: 'INSTRUCTOR_TO_CUSTOMER',
        overallRating: 4,
        comment: 'Trainer words about the customer',
        confidentialNote: PRIVATE_NOTE,
        state: 'SUBMITTED',
        submittedAt: new Date(),
      },
    });
    sessionIds.push(session.id);
  }

  return {
    trainer,
    userId: user.id,
    customerId: customer.id,
    mobile,
    bookingId: booking.id,
    code: booking.code,
    sessionIds,
    serviceName: `Aerial Hoop ${stamp}`,
  };
}

export async function removeReviewWorld(db, w) {
  const sides = [w.customerId, w.trainer.providerId];
  await db.reviewReport.deleteMany({ where: { review: { bookingId: w.bookingId } } });
  await db.trustEvent.deleteMany({ where: { customerId: w.customerId } });
  await db.review.deleteMany({ where: { bookingId: w.bookingId } });
  await db.ratingAggregate.deleteMany({ where: { subjectId: { in: sides } } });
  await db.bookingSession.deleteMany({ where: { bookingId: w.bookingId } });
  await db.booking.deleteMany({ where: { id: w.bookingId } });
  await db.address.deleteMany({ where: { customerId: w.customerId } });
  await db.customerProfile.deleteMany({ where: { id: w.customerId } });
  await db.refreshToken.deleteMany({ where: { userId: w.userId } });
  await db.otpRequest.deleteMany({ where: { mobile: w.mobile } });
  await db.user.deleteMany({ where: { id: w.userId } });
  await removeProvider(db, w.trainer);
}

/** A second admin whose role may read reviews but not approve or export them. */
export async function withSupportAgent(db, base, run) {
  const bcrypt = await import('bcryptjs');
  const email = `smoke-support-${Date.now()}@hellofit.test`;
  const password = `Smoke!${Math.random().toString(36).slice(2)}A1`;
  const role = await db.role.findFirstOrThrow({ where: { slug: 'support-agent' } });
  const admin = await db.adminUser.create({
    data: { email, name: 'Smoke Support', passwordHash: await bcrypt.hash(password, 10), roleId: role.id },
  });
  try {
    const login = await fetch(`${base}/admin/auth/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email, password }),
    }).then((r) => r.json());
    await run(login?.data?.accessToken ?? '');
  } finally {
    await db.refreshToken.deleteMany({ where: { adminUserId: admin.id } });
    await db.adminUser.delete({ where: { id: admin.id } });
  }
}
