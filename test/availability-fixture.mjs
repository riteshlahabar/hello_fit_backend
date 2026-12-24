/**
 * Two trainers for the page-67 suite: one **approved**, who may write
 * availability, and one still **pending**, who may only read it.
 *
 * Built through Prisma rather than the API for the reason
 * `trainer-app-fixture.mjs` gives: no endpoint produces an approved trainer,
 * and driving onboarding here would test that module instead of this one.
 *
 * Nothing from `trainer-app-fixture` is reused — that world builds a booking,
 * five sessions and a customer address, none of which availability needs.
 */

/**
 * `dd-mm-yyyy`, offset by whole days from today — hard rule 4 on the wire.
 * Here rather than in the suite so the refusal and ring helpers share it.
 */
export function ddmmyyyy(offset = 0) {
  const d = new Date();
  d.setDate(d.getDate() + offset);
  const pad = (n) => String(n).padStart(2, '0');
  return `${pad(d.getDate())}-${pad(d.getMonth() + 1)}-${d.getFullYear()}`;
}

/**
 * The weekday numbers the next `count` days actually cover.
 *
 * A range only saves rows for weekdays that fall inside it, so a fixed
 * `[1,2,3,4,5]` would save nothing on the days of the week where a 3-day
 * window misses Monday — and the assertion would fail on Fridays only.
 */
export function weekdaysFromTomorrow(count) {
  const days = [];
  for (let i = 1; i <= count; i += 1) {
    const d = new Date();
    d.setDate(d.getDate() + i);
    days.push(d.getDay());
  }
  return [...new Set(days)].sort((a, b) => a - b);
}

/** A trainer at a given onboarding stage, with a mobile to sign in with. */
async function makeTrainer(db, stamp, mobile, stage) {
  const user = await db.user.create({
    // `roles` is a column on User, not derived from the profile — without
    // INSTRUCTOR in it the token is a customer's and every route 403s.
    data: { mobile, status: 'ACTIVE', roles: ['CUSTOMER', 'INSTRUCTOR'] },
  });

  const profile = await db.instructorProfile.create({
    data: {
      userId: user.id,
      name: `Availability Trainer ${stamp}`,
      experienceYears: 4,
      specialisations: ['Yoga'],
      // ACTIVE + APPROVED together are what `requireApproved` checks; a
      // pending trainer is deliberately left at the stage it applied in.
      status: 'ACTIVE',
      kycStatus: stage === 'APPROVED' ? 'VERIFIED' : 'PENDING',
      onboardingStage: stage,
      // The wizard stamps this on submit, which is also what moves the stage
      // off APPLIED — so the fixture keeps the two in step (02-12-2026).
      registeredAt: stage === 'APPLIED' ? null : new Date(),
      // Trained too, so an active training question never locks this suite.
      trainingCompletedAt: stage === 'APPROVED' ? new Date() : null,
    },
  });

  return { userId: user.id, profileId: profile.id, mobile };
}

export async function createTrainers(db, stamp, approvedMobile, pendingMobile) {
  const approved = await makeTrainer(db, stamp, approvedMobile, 'APPROVED');
  const pending = await makeTrainer(db, stamp, pendingMobile, 'APPLIED');
  const other = await makeTrainer(
    db,
    stamp,
    `7${stamp}`.slice(0, 10),
    'APPROVED',
  );

  return { approved, pending, other };
}

export async function removeTrainers(db, made) {
  const ids = [made.approved.profileId, made.pending.profileId, made.other.profileId];

  // Rules first: the FK cascades, but deleting them by hand keeps the suite
  // honest about how many rows it created.
  await db.availabilityRule.deleteMany({ where: { instructorId: { in: ids } } });
  await db.availabilityOverride.deleteMany({
    where: { instructorId: { in: ids } },
  });
  await db.instructorProfile.deleteMany({ where: { id: { in: ids } } });
  await db.user.deleteMany({
    where: {
      id: { in: [made.approved.userId, made.pending.userId, made.other.userId] },
    },
  });
}
