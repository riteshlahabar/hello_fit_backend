/**
 * The Package page, wired — client, 17 Nov 2026.
 *
 * Replaces `smoke-web-plans.mjs`. Membership plans were deleted; the page at
 * /packages now lists the administered packages, and /plans is gone.
 *
 * The negative assertions carry the weight, as everywhere else here: a page
 * still rendering the demo's membership tiers looks perfectly healthy.
 *
 *   SMOKE_SITE_URL=http://localhost:3001 npm run smoke:web-packages
 */
import { smoke } from './smoke-harness.mjs';

const SITE = process.env.SMOKE_SITE_URL ?? 'http://localhost:3001';
const s = smoke();
const stamp = String(Date.now()).slice(-6);

let madeId = '';
// The package is sold on a service (client, 18 Nov 2026): a package with no
// service ticked is shown nowhere, so the fixture picks one up front.
const services = await s.call('GET', '/services', undefined, 200, 'none');
const target = (services?.data ?? [])[0];
s.check('a service exists to sell against', Boolean(target), true);


s.section('an administered package reaches the website');

await s.withAdmin(async () => {
  const created = await s.call(
    'POST',
    '/admin/packages',
    {
      name: `Web Pack ${stamp}`,
      icon: '🧪',
      sessionCount: 12,
      validityDays: 45,
      percentAdjust: -17,
      freeSessionCount: 2,
      sortOrder: 50,
      serviceIds: [target.id],
    },
    201,
  );

  madeId = created?.data?.id ?? '';
  s.check('package created', madeId.length > 20, true);
});

const published = await s.call('GET', '/packages', undefined, 200, 'none');
const mine = (published?.data ?? []).find((row) => row.id === madeId);

s.check('the new package is public', Boolean(mine), true);
s.check('its sessions', mine?.sessionCount, 12);
s.check('its validity', mine?.validityDays, 45);
s.check('its percent', mine?.percentAdjust, -17);
s.check('its free sessions', mine?.freeSessionCount, 2);
// A package holds a percent; the rate belongs to the service, so the page
// shows terms and never a rupee figure of its own.
s.check('no price without a service', mine?.price, null);

s.section('no service picked: the prompt, not the cards');

/**
 * **These six moved behind `?service=` on 18 Nov 2026** and this suite went on
 * asking for them at `/packages`, so it failed for three days reporting the
 * card as broken when the card was correctly absent. The client's instruction
 * was that a package shows no rupees until a service supplies the rate, and
 * a card with no money on it reads as a missing price — so the page shows a
 * prompt instead and the cards appear only once a service is chosen.
 */
const bare = await fetch(`${SITE}/packages`).then((r) => r.text());

s.check('served', bare.length > 1000, true);
s.check('the prompt stands in for the cards', bare.includes('Choose a category above'), true);
s.check('and no card is rendered', bare.includes(`Web Pack ${stamp}`), false);

s.section('a service picked: the page is handed its priced packages');

/**
 * Since 15-12-2026 (client) the cards are drawn in the browser, after the
 * health questions, so their text is not in the served HTML. What the server
 * still decides is which packages the page is given and at what price; the
 * questions and the links are `smoke:web-category-flow`.
 */
const html = await fetch(`${SITE}/packages?service=${target.slug}`).then((r) => r.text());
s.check('the package reaches the page', html.includes(`Web Pack ${stamp}`), true);
s.check('no card before the questions', html.includes('>Choose this package<'), false);
s.check('the picker is on the page', html.includes('service-picker'), true);

const rate = Number(target?.basePrice ?? 0);
s.check('the service carries a rate to price against', rate > 0, true);
const sold = await s.call('GET', `/packages?serviceId=${target.id}`, undefined, 200, 'none');
// 12 sessions at the service rate, less the package's 17%.
s.check(
  'priced at the service rate',
  Math.round((sold?.data ?? []).find((row) => row.id === madeId)?.price),
  Math.round(rate * 12 * 0.83),
);

s.section('the membership design is gone, not reworded');

s.check('no monthly/yearly switch', html.includes('billing-switch'), false);
s.check('no tier comparison', html.includes('Compare membership benefits'), false);
s.check('no membership FAQs', html.includes('Membership FAQs'), false);
s.check('no plan-selection modal', html.includes('Membership selection'), false);
s.check('the old route is gone', (await fetch(`${SITE}/plans`)).status, 404);

s.section('deactivating takes it off the website');

await s.withAdmin(async () => {
  await s.call('PATCH', `/admin/packages/${madeId}/status`, { isActive: false });
});

const after = await s.call('GET', '/packages', undefined, 200, 'none');
s.check(
  'gone from the public list',
  (after?.data ?? []).some((row) => row.id === madeId),
  false,
);

s.section('cleanup');

await s.cleanup(async (db) => {
  await db.package.delete({ where: { id: madeId } });
});

s.done();
