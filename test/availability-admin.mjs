/**
 * The admin read-back of a trainer's availability on the Trainer View page
 * (client, 04-12-2026) — `GET /admin/instructors/:id` carries an
 * `availability` block beside `serviceAreas`.
 *
 * Its own file so `smoke-trainer-availability.mjs` stays under 200 lines, and
 * because these are the only assertions in that suite driven by an **admin**
 * token rather than the trainer's own.
 *
 * Three things are worth asserting and nothing else is: what admin reads is
 * the same grouping the provider saved, an **expired** range is not listed,
 * and a trainer who never published reads as such rather than as an empty
 * table ops cannot interpret.
 */

/** The `dd-mm-yyyy` -> `Date` the fixture insert needs, UTC midnight. */
function dateDaysAgo(days) {
  const d = new Date();
  d.setUTCHours(0, 0, 0, 0);
  d.setUTCDate(d.getUTCDate() - days);
  return d;
}

export async function assertAdminView(s, as, made, ctx) {
  const { ddmmyyyy, weekdaysFromTomorrow, rangesSoFar } = ctx;

  // A range starting **today** — every range the suite saved so far starts
  // tomorrow or later, so without this one `state` would never be ACTIVE and
  // the badge the panel draws would be untested.
  s.section('a range starting today reads ACTIVE for admin');
  const todayRange = await as(
    'POST',
    '/app/instructor/availability/ranges',
    {
      fromDate: ddmmyyyy(0),
      toDate: ddmmyyyy(2),
      weekdays: weekdaysFromTomorrow(2),
      slots: [{ startMinute: 480, endMinute: 540 }],
    },
    201,
  );
  const activeRangeId = todayRange?.meta?.rangeId;

  // An expired range cannot be created through the API — the validator
  // refuses a From date in the past — so it goes in through Prisma. It is the
  // one case the panel's "all your ranges have passed" message depends on.
  await s.cleanup((db) =>
    db.availabilityRule.create({
      data: {
        instructorId: made.approved.profileId,
        rangeId: crypto.randomUUID(),
        weekday: 1,
        startMinute: 600,
        endMinute: 660,
        effectiveFrom: dateDaysAgo(20),
        effectiveTo: dateDaysAgo(10),
      },
    }),
  );

  await s.withAdmin(async () => {
    s.section('admin Trainer View carries the availability block');
    const detail = await s.call(
      'GET',
      `/admin/instructors/${made.approved.profileId}`,
      undefined,
      200,
      'admin',
    );
    const view = detail?.data?.availability;

    s.check('everPublished', view?.everPublished, true);
    // Current + upcoming only: the ranges the trainer saved, plus today's,
    // and **not** the expired row inserted above.
    s.check('expired range is not listed', view?.ranges?.length, rangesSoFar + 1);
    s.check(
      'the range starting today is ACTIVE',
      view?.ranges?.find((r) => r.rangeId === activeRangeId)?.state,
      'ACTIVE',
    );
    s.check(
      'a later range is UPCOMING',
      view?.ranges?.find((r) => r.fromDate === ddmmyyyy(2))?.state,
      'UPCOMING',
    );
    // Formatted on the way out, hard rule 4 — the panel prints as it comes.
    s.check('fromDate is dd-mm-yyyy', view?.ranges?.[0]?.fromDate, ddmmyyyy(0));
    s.check(
      'slot times are 12-hour strings',
      view?.ranges?.[0]?.slots?.[0]?.startTime,
      '08:00 AM',
    );
    s.check(
      'weekdays are named, not numbers',
      typeof view?.ranges?.[0]?.weekdayLabels?.[0],
      'string',
    );

    s.section('a trainer who never published reads as unpublished');
    const pending = await s.call(
      'GET',
      `/admin/instructors/${made.pending.profileId}`,
      undefined,
      200,
      'admin',
    );
    s.check('never published', pending?.data?.availability?.everPublished, false);
    s.check('no ranges', pending?.data?.availability?.ranges, []);
  });
}
