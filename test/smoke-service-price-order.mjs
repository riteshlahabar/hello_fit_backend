/**
 * "Choose your service" is cheapest first, name as the tie-break (client,
 * 22-12-2026) — on the two routes the website and the customer app read:
 * `GET /services` and the services of `GET /providers/:id`.
 *
 * The prices are 800, 900, 900 and 1000 because `basePrice` travels as text,
 * where "1000" comes first. The names run the other way, so neither a text
 * sort nor the old name sort can pass, and nor can insertion order.
 *
 *   npm run smoke:service-price-order
 */
import { smoke } from './smoke-harness.mjs';
import { createProvider, removeProvider } from './provider-search-fixture.mjs';

const s = smoke();
const stamp = String(Date.now()).slice(-6);

/** Added to the fixture's own "Aerial Hoop" at 900, in this order. */
const EXTRA = [
  ['Aerial Arc', 1000],
  ['Aerial Zen', 800],
  ['Aerial Core', 900],
];
const CHEAPEST_FIRST = ['Aerial Zen', 'Aerial Core', 'Aerial Hoop', 'Aerial Arc'];

const names = (rows) => (rows ?? []).map((row) => row.name.replace(` ${stamp}`, ''));

let made = null;
const extraIds = [];

try {
  s.section('fixtures: one trainer teaching four services of one category');

  await s.cleanup(async (db) => {
    made = await createProvider(db, stamp);

    for (const [name, basePrice] of EXTRA) {
      const service = await db.service.create({
        data: {
          categoryId: made.categoryId,
          name: `${name} ${stamp}`,
          slug: `${name.toLowerCase().replace(' ', '-')}-${stamp}`,
          durationMin: 60,
          basePrice,
          commissionPct: 25,
        },
      });
      extraIds.push(service.id);
      await db.instructorService.create({
        data: { instructorId: made.providerId, serviceId: service.id, isActive: true },
      });
    }

    await db.instructorService.updateMany({
      where: { instructorId: made.providerId },
      data: { approvedAt: new Date() },
    });
  });

  s.section('GET /services');

  const get = (path) => s.call('GET', path, undefined, 200, 'none');

  const category = await get(`/services?categoryId=${made.categoryId}`);
  s.check('category: cheapest first', names(category?.data), CHEAPEST_FIRST);
  s.check('prices still travel as text', category?.data?.map((r) => r.basePrice), ['800', '900', '900', '1000']);

  const searched = await get(`/services?search=${stamp}`);
  s.check('search: cheapest first', names(searched?.data), CHEAPEST_FIRST);

  // What `/packages` and the app fetch, then narrow to a category themselves.
  const all = (await get('/services'))?.data ?? [];
  const prices = all.map((row) => Number(row.basePrice));
  s.check('whole catalogue ascends', prices, [...prices].sort((a, b) => a - b));
  s.check(
    'narrowed by the client, still cheapest first',
    names(all.filter((row) => row.category?.id === made.categoryId)),
    CHEAPEST_FIRST,
  );

  s.section('GET /providers/:id');

  const trainer = await get(`/providers/${made.providerId}`);
  s.check('trainer: cheapest first', names(trainer?.data?.services), CHEAPEST_FIRST);
  s.check('trainer: the prices', trainer?.data?.services?.map((r) => r.price), [800, 900, 900, 1000]);

  s.section('the admin list keeps its name order');

  await s.withAdmin(async () => {
    const admin = await s.call('GET', `/admin/catalog/services?categoryId=${made.categoryId}`);
    s.check('admin: by name', names(admin?.data), ['Aerial Arc', 'Aerial Core', 'Aerial Hoop', 'Aerial Zen']);
  });
} finally {
  s.section('cleanup');

  await s.cleanup(async (db) => {
    await db.instructorService.deleteMany({ where: { serviceId: { in: extraIds } } });
    await db.service.deleteMany({ where: { id: { in: extraIds } } });
    if (made) await removeProvider(db, made);
    s.check('nothing left behind', await db.service.count({ where: { slug: { endsWith: `-${stamp}` } } }), 0);
  });
}

s.done();
