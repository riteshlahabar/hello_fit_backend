/**
 * Phase 5 — the trainer profile wired, the link sweep, and the trainer
 * carried through the booking chain. 13 Nov 2026.
 *
 * The profile was the last dead end in the customer journey: a page about one
 * invented person ("Sneha Patil", 4.9 from 120 sample reviews, ₹600, MON 02
 * Nov / 11:00 AM) with all 32 of its buttons inert. It is server-rendered, so
 * the real values ARE in the HTML and can be asserted directly — unlike
 * billing, which fetches in the browser.
 *
 * The valuable assertions are the three honesty groups:
 *
 *   * the invented person is **gone**, not merely unwired;
 *   * the sixteen fake day/time buttons are **gone** — the slot engine needs
 *     a signed-in customer's address, so a public profile cannot fill that
 *     grid truthfully (client's call, 13 Nov);
 *   * `instructorId` really reaches the API on both `GET /slots` and
 *     `POST /bookings`, because a customer who picks a trainer, sees only
 *     that trainer's times and is then auto-assigned somebody else is the one
 *     failure that makes the whole phase pointless.
 *
 *   SMOKE_SITE_URL=http://localhost:3001 npm run smoke:web-trainer-profile
 */
import { smoke } from './smoke-harness.mjs';
import { checkTrainerReachesApi } from './web-trainer-profile-booking-checks.mjs';
import { checkProfilePage, checkProfilePhoto } from './web-trainer-profile-page-checks.mjs';

const SITE = process.env.SMOKE_SITE_URL ?? 'http://localhost:3001';
const s = smoke();

const get = (path) => fetch(`${SITE}${path}`).then((r) => r.text());
const status = (path) =>
  fetch(`${SITE}${path}`, { redirect: 'manual' }).then((r) => r.status);

s.section('a real provider to open');

const listed = await s.call('GET', '/providers?limit=3', undefined, 200, 'none');
const provider = listed?.data?.[0];

if (!provider) {
  console.error('no public provider seeded — run the seed before this suite');
  process.exit(1);
}

s.check('provider has an id', typeof provider.id, 'string');
s.check('provider has a name', provider.name?.length > 1, true);

const detail = await s.call('GET', `/providers/${provider.id}`, undefined, 200, 'none');
s.check('detail is the same provider', detail?.data?.id, provider.id);

await checkProfilePage(s, { get, status, provider, detail });
await checkProfilePhoto(s, { get, status, provider });

s.section('a bad or missing id is honest, not a crash');

s.check('no id → 200', await status('/trainer-profile'), 200);
s.check(
  'no id says so',
  (await get('/trainer-profile')).includes('No trainer selected'),
  true,
);

const unknown = '00000000-0000-4000-8000-000000000000';
s.check('unknown id → 200', await status(`/trainer-profile?id=${unknown}`), 200);
s.check(
  'unknown id says not found',
  (await get(`/trainer-profile?id=${unknown}`)).includes('Trainer not found'),
  true,
);

s.section('the link sweep: no anchor points at nothing');

const home = await get('/');
const login = await get('/login');

for (const dead of ['href="#search"', 'href="#footer"']) {
  s.check(`home has no ${dead}`, home.includes(dead), false);
}

for (const dead of ['href="#terms"', 'href="#privacy"']) {
  s.check(`login has no ${dead}`, login.includes(dead), false);
}

s.check('terms route exists', await status('/terms-conditions'), 200);
s.check('privacy route exists', await status('/privacy-policy'), 200);
s.check('login links the real terms', login.includes('/terms-conditions'), true);
s.check('login links the real privacy', login.includes('/privacy-policy'), true);

s.section('the homepage band is real people now');

for (const fake of [
  'Alex Morgan',
  'Maya Sharma',
  'Rohan Mehta',
  'illustrative prototype content',
  'Real provider listings will be connected',
  'next design stage',
]) {
  s.check(`home has no "${fake}"`, home.includes(fake), false);
}

s.check('home shows the live provider', home.includes(provider.name), true);
s.check(
  'home card opens the profile',
  home.includes(`/trainer-profile?id=${provider.id}`),
  true,
);

s.section('category cards open the packages page (client, 15-12-2026)');

const categories = await s.call('GET', '/categories', undefined, 200, 'none');
const first = categories?.data?.[0];

s.check(
  'card carries a real categoryId',
  home.includes(`/packages?category=${first.id}`),
  true,
);
s.check(
  'and the search page honours it',
  await status(`/find-a-trainer?categoryId=${first.id}`),
  200,
);

const { mobile, addressId, serviceId } = await checkTrainerReachesApi(s, {
  provider,
  detail,
  unknown,
});

s.section('the API still refuses what it should');

await s.noToken('GET', `/app/customer/slots?serviceId=${serviceId}&date=${s.day(2)}&addressId=${addressId}`);
await s.call('GET', '/providers/not-a-uuid', undefined, 400, 'none');
await s.call('GET', `/providers/${unknown}`, undefined, 404, 'none');

await s.cleanup(async (db) => {
  const user = await db.user.findFirst({ where: { mobile } });
  if (!user) return;

  const customer = await db.customerProfile.findFirst({ where: { userId: user.id } });
  if (customer) {
    const bookings = await db.booking.findMany({
      where: { customerId: customer.id },
      select: { id: true },
    });
    const ids = bookings.map((b) => b.id);

    if (ids.length) {
      await db.bookingSession.deleteMany({ where: { bookingId: { in: ids } } });
      await db.booking.deleteMany({ where: { id: { in: ids } } });
    }

    await db.address.deleteMany({ where: { customerId: customer.id } });
    await db.customerProfile.delete({ where: { id: customer.id } });
  }

  await db.user.delete({ where: { id: user.id } });
});

s.done();
