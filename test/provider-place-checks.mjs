/**
 * The place filters of `GET /providers` against a trainer whose areas came
 * from Google Places. Part of `smoke-provider-search.mjs`, in its own file for
 * the 200-line rule. Leaves the fixture's own area link as it found it.
 */
export async function googleAreaChecks(s, { made, stamp, listed }) {
  s.section('a trainer who picked their areas from Google (03-12-2026)');

  // Page 18 saves to `instructor_service_locations` and nothing copies it to
  // `instructor_service_areas`, so the filters have to read both.
  const byPlace = async () => [
    await listed(`?areaId=${made.areaId}`),
    await listed(`?cityId=${made.cityId}`),
    await listed(`?cityId=${made.cityId}&areaId=${made.areaId}`),
  ].join(' ');

  let google = { id: '' };
  await s.cleanup(async (db) => {
    await db.instructorServiceArea.deleteMany({ where: { instructorId: made.providerId } });
  });
  s.check('no area in either table: not found', await byPlace(), 'false false false');

  await s.cleanup(async (db) => {
    google = await db.instructorServiceLocation.create({
      data: {
        instructorId: made.providerId,
        placeId: `smoke-${stamp}`,
        formattedAddress: `Central ${stamp}`,
        city: 'Elsewhere',
        lat: 18.5,
        lng: 73.8,
        areaId: made.areaId,
        isBase: true,
      },
    });
  });
  s.check('linked to our area: found by area and city', await byPlace(), 'true true true');
  s.check('still ANDed with the name search', await listed(`?areaId=${made.areaId}&q=zzzznotathing`), false);

  const relocate = (data) =>
    s.cleanup((db) => db.instructorServiceLocation.update({ where: { id: google.id }, data }));

  await relocate({ areaId: null, city: `SEARCHVILLE ${stamp}` });
  s.check('not linked: found by its city, not by an area', await byPlace(), 'false true false');
  await relocate({ city: 'Elsewhere' });
  s.check('another city: not found', await byPlace(), 'false false false');
  await relocate({ areaId: made.areaId, deletedAt: new Date() });
  s.check('removed by the trainer: not found', await byPlace(), 'false false false');

  await s.cleanup(async (db) => {
    await db.instructorServiceLocation.delete({ where: { id: google.id } });
    await db.instructorServiceArea.create({
      data: { instructorId: made.providerId, areaId: made.areaId },
    });
  });
}
