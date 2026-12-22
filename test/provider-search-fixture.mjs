/**
 * A provider the search suite fully controls — city, area, category, service,
 * account and profile — so it can be walked through every visibility state
 * without touching seeded data.
 *
 * Same shape as `admin-fixture.mjs` and `serviceability-fixture.mjs`: created
 * and torn down by id, nothing left behind.
 *
 * Built straight through Prisma rather than the API because there is no
 * endpoint that creates a provider with KYC already verified — onboarding is a
 * multi-stage workflow with document uploads, and driving it here would test
 * `instructor/` rather than the search.
 */

/**
 * The one `rangeId` every rule row of this fixture shares — a range is the
 * unit page 67 saves and deletes, and seven loose ids would read as seven
 * one-day ranges. A literal rather than `randomUUID()` so the teardown can
 * find them without carrying the id around.
 */
const FIXTURE_RANGE_ID = '11111111-1111-4111-8111-111111111111';

/**
 * @type {(db: any, stamp: string) => Promise<{
 *   userId: string, providerId: string, serviceId: string,
 *   categoryId: string, areaId: string, cityId: string }>}
 */
export async function createProvider(db, stamp) {
  const city = await db.city.create({
    data: { name: `Searchville ${stamp}`, state: 'Maharashtra' },
  });

  const area = await db.serviceArea.create({
    data: { cityId: city.id, name: `Central ${stamp}` },
  });

  const category = await db.serviceCategory.create({
    data: { name: `Aerial ${stamp}`, slug: `aerial-${stamp}`, sortOrder: 99 },
  });

  const service = await db.service.create({
    data: {
      categoryId: category.id,
      name: `Aerial Hoop ${stamp}`,
      slug: `aerial-hoop-${stamp}`,
      durationMin: 60,
      basePrice: 900,
      commissionPct: 25,
    },
  });

  const user = await db.user.create({
    data: { mobile: `7${stamp}${stamp.slice(0, 3)}`.slice(0, 10), status: 'ACTIVE' },
  });

  const provider = await db.instructorProfile.create({
    data: {
      userId: user.id,
      name: `Smoke Provider ${stamp}`,
      experienceYears: 9,
      specialisations: ['Aerial'],
      ratingAvg: 4.9,
      ratingCount: 12,
      status: 'ACTIVE',
      kycStatus: 'VERIFIED',
      // A real provider finished registration; only approval is outstanding
      // (client, 02-12-2026) — an unregistered row is off the admin list.
      registeredAt: new Date(),
      // No break between sessions, chosen: the suites book on the hour. The
      // default of 15 is `smoke-session-gap.mjs`'s own.
      sessionGapMin: 0,
      // Active but NOT approved: the suite's first assertion is that this
      // state is invisible, so approval has to be the administrator's doing.
      instructorServices: {
        // Provider-set pricing was removed on 17-11-2026 — the rate is
        // Service.basePrice and the same whoever delivers the session.
        create: { serviceId: service.id, isActive: true },
      },
      instructorServiceAreas: { create: { areaId: area.id } },
      // **A real availability range, from 02-12-2026.** Until then a provider
      // with no rule was treated as open across the institute window, so
      // fixtures did not need one. `openWhenNoRules` is now false — no range
      // means no start times — and a provider built without one would make
      // every slot assertion downstream fail for the right reason in the
      // wrong place. All 7 weekdays, 06:00-20:00, open-ended: one range.
      availabilityRules: {
        create: [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({
          rangeId: FIXTURE_RANGE_ID,
          weekday,
          startMinute: 6 * 60,
          endMinute: 20 * 60,
          effectiveFrom: new Date(Date.UTC(2026, 0, 1)),
          effectiveTo: null,
          isActive: true,
        })),
      },
    },
  });

  return {
    userId: user.id,
    providerId: provider.id,
    serviceId: service.id,
    categoryId: category.id,
    areaId: area.id,
    cityId: city.id,
  };
}

/** Removes everything `createProvider` made, children first. */
export async function removeProvider(db, made) {
  await db.availabilityRule.deleteMany({ where: { instructorId: made.providerId } });
  await db.instructorServiceArea.deleteMany({ where: { instructorId: made.providerId } });
  await db.instructorService.deleteMany({ where: { instructorId: made.providerId } });
  await db.instructorProfile.deleteMany({ where: { id: made.providerId } });
  await db.user.deleteMany({ where: { id: made.userId } });
  await db.service.deleteMany({ where: { id: made.serviceId } });
  await db.serviceCategory.deleteMany({ where: { id: made.categoryId } });
  await db.serviceArea.deleteMany({ where: { id: made.areaId } });
  await db.city.deleteMany({ where: { id: made.cityId } });
}
