/**
 * Page 18's service areas — the Google Places search that replaced the typed
 * Area / City / PIN boxes (client, 03-12-2026).
 *
 * Runs with **no** `GOOGLE_PLACES_API_KEY`, which is the state the client left
 * us in: `StubPlacesProvider` is bound, `meta.configured` is false, and a
 * `manual:<address>` id is what saves a row. That is deliberate — the rules
 * being tested here (one base, the upsert, the last-one refusal, the master
 * link) are ours, not Google's, and they must hold either way.
 *
 * Run: `npm run smoke:trainer-service-locations` (needs NODE_ENV=development).
 */
import { smoke } from './smoke-harness.mjs';

const s = smoke();
const { mobile } = await s.loginCustomer();

const stamp = String(Date.now()).slice(-6);
const as = (method, path, body, expect = 200) =>
  s.call(method, path, body, expect, 'instructor');

const KOTHRUD = 'manual:Kothrud, Pune, Maharashtra 411038';
const BANER = 'manual:Baner, Pune, Maharashtra 411045';
const UNSEEDED = `manual:Nowhereville ${stamp}, Pune, Maharashtra 999999`;

s.section('apply, then re-login so the token carries INSTRUCTOR');
await s.call('POST', '/app/instructor/apply', { name: 'Areas Smoke' }, 201, 'customer');
const sent = await s.call('POST', '/auth/otp/send', { mobile }, 200, 'none');
const verified = await s.call(
  'POST',
  '/auth/otp/verify',
  { mobile, code: sent?.data?.devCode },
  200,
  'none',
);
s.setToken('instructor', verified?.data?.accessToken);

s.section('the search tells the app it is not configured, not "no results"');
const suggest = await as('GET', '/app/instructor/places/suggest?q=kothrud');
s.check('data is an array', Array.isArray(suggest?.data), true);
s.check('and empty with no key', suggest?.data?.length, 0);
s.check('meta says why', suggest?.meta?.configured, false);
// The DTO, not the provider: two characters is a billed call for nothing.
await as('GET', '/app/instructor/places/suggest?q=ko', undefined, 400);

s.section('a fresh provider has no areas');
const empty = await as('GET', '/app/instructor/service-locations');
s.check('empty list', empty?.data?.length, 0);

s.section('the first area saved becomes the base');
const first = await as('POST', '/app/instructor/service-locations', {
  placeId: KOTHRUD,
}, 201);
s.check('base pill on the only row', first?.data?.isBase, true);
s.check('area split out of the address', first?.data?.area, 'Kothrud');
s.check('city split out', first?.data?.city, 'Pune');
s.check('PIN split out', first?.data?.pincode, '411038');
s.check('a coordinate is stored', typeof first?.data?.lat, 'number');
// Rule 4 — dd-mm-yyyy HH:mm:ss, Asia/Kolkata.
s.check(
  'addedAt is dd-mm-yyyy HH:mm:ss',
  /^\d{2}-\d{2}-\d{4} \d{2}:\d{2}:\d{2}$/.test(first?.data?.addedAt ?? ''),
  true,
);
// The best-effort link to the admin master, matched on PIN first. The dev seed
// carries Kothrud / 411038, so this one finds it and customer search can
// surface the provider there.
s.check('a seeded PIN links to the master', first?.data?.searchable, true);

s.section('an area admin has not seeded saves, but is flagged unsearchable');
const unseeded = await as('POST', '/app/instructor/service-locations', {
  placeId: UNSEEDED,
}, 201);
s.check('the row is still saved', unseeded?.data?.pincode, '999999');
s.check('and flagged for the app to explain', unseeded?.data?.searchable, false);
await as('DELETE', `/app/instructor/service-locations/${unseeded?.data?.id}`);

s.section('a second area is added, and does not steal the base');
const second = await as('POST', '/app/instructor/service-locations', {
  placeId: BANER,
}, 201);
s.check('second row is not the base', second?.data?.isBase, false);
const two = await as('GET', '/app/instructor/service-locations');
s.check('two areas', two?.data?.length, 2);
s.check('base sorts first', two?.data?.[0]?.area, 'Kothrud');

s.section('re-picking the same place updates the row, not lists it twice');
await as('POST', '/app/instructor/service-locations', { placeId: BANER }, 201);
const stillTwo = await as('GET', '/app/instructor/service-locations');
s.check('still two areas', stillTwo?.data?.length, 2);

s.section('Set as base moves the pill, and exactly one row holds it');
const moved = await as(
  'PATCH',
  `/app/instructor/service-locations/${second?.data?.id}/base`,
);
s.check('one base', moved?.data?.filter((r) => r.isBase).length, 1);
s.check('and it is the one asked for', moved?.data?.[0]?.id, second?.data?.id);
// The radius is measured from the base, so the profile must have followed it.
const profile = await as('GET', '/app/instructor/profile');
s.check('home base mirrored onto the profile', profile?.data?.homeBaseLat !== null, true);

s.section('removing the base promotes the next row');
const afterRemove = await as(
  'DELETE',
  `/app/instructor/service-locations/${second?.data?.id}`,
);
s.check('one area left', afterRemove?.data?.length, 1);
s.check('and it inherited the base', afterRemove?.data?.[0]?.isBase, true);

s.section('the last area cannot be removed — the field is compulsory');
const refused = await as(
  'DELETE',
  `/app/instructor/service-locations/${first?.data?.id}`,
  undefined,
  409,
);
s.check('refusal names the rule', s.errorCode(refused), 'SERVICE_LOCATION_LAST_ONE');

s.section('an unconfirmable place is a 400, not a half-written row');
await as(
  'POST',
  '/app/instructor/service-locations',
  { placeId: `ChIJ_not_a_real_place_${stamp}` },
  400,
);
const unchanged = await as('GET', '/app/instructor/service-locations');
s.check('still one area', unchanged?.data?.length, 1);

s.section('a row belonging to nobody is a 404, never a leak');
await as(
  'DELETE',
  '/app/instructor/service-locations/00000000-0000-4000-8000-000000000000',
  undefined,
  404,
);
await as('GET', '/app/instructor/service-locations/not-a-uuid', undefined, 404);

s.section('the routes are shut without a token, and to a customer');
await s.noToken('GET', '/app/instructor/service-locations');
await s.call('GET', '/app/instructor/service-locations', undefined, 403, 'customer');
await s.call('GET', '/app/instructor/places/suggest?q=kothrud', undefined, 403, 'customer');

await s.cleanup(async (db) => {
  const user = await db.user.findUnique({ where: { mobile } });
  if (!user) return;
  const profile = await db.instructorProfile.findUnique({
    where: { userId: user.id },
    select: { id: true },
  });
  if (profile) {
    await db.instructorServiceLocation.deleteMany({
      where: { instructorId: profile.id },
    });
  }
  await db.user.delete({ where: { id: user.id } });
});

s.done();
