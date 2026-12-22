/**
 * The website's category-first booking (client, 15-12-2026): category ->
 * health questions -> services -> package -> trainer -> checkout -> the
 * after-booking questions.
 *
 * Two halves. The served pages, for the links that carry `?category=`; and
 * the site's own `answer-rules.ts`, imported here so what the forms build is
 * posted to the real API rather than to a copy of the rules. What the browser
 * draws after hydration is not covered.
 *
 *   SMOKE_SITE_URL=http://localhost:3001 npm run smoke:web-category-flow
 */
import { smoke, day } from './smoke-harness.mjs';
import { createPair, removePair, TIER_4 } from './questionnaire-fixture.mjs';
import {
  allowedTiers, previousValues, restricting, toAnswers, toggleOption, validateAnswers,
} from '../../hellofit_customer_web/src/lib/answer-rules.ts';
import { afterLoginPath, loginHref, packagesHref } from '../../hellofit_customer_web/src/lib/category-flow.ts';

const SITE = process.env.SMOKE_SITE_URL ?? 'http://localhost:3001';
const s = smoke();
const stamp = String(Date.now()).slice(-6);
const page = (path) => fetch(SITE + path).then((r) => r.text());
const addressIds = [];
const bookingIds = [];
let made;
let slug = '';

await s.cleanup(async (db) => {
  made = await createPair(db, stamp);
  slug = (await db.service.findUnique({ where: { id: made.a.serviceId } })).slug;
});
const { serviceId, categoryId } = made.a;
const { packageId } = made.extra;

s.section('pages');
const categories = (await s.call('GET', '/categories', undefined, 200, 'none'))?.data ?? [];
// Not "the first category": several share a sortOrder, so which one leads is not fixed.
const cards = [...(await page('/')).matchAll(/class="category-card" href="([^"]*)"/g)].map((m) => m[1]);
s.check('every home card opens packages on a real category', cards.length > 0 && cards.every((href) => categories.some((c) => href === packagesHref(c.id))), true);
const bare = await page('/packages');
s.check('dropdown lists every category', categories.every((c) => bare.includes(`value="${c.id}"`)), true);
s.check('and no service', bare.includes(`value="${slug}"`), false);
s.check('category prompt', bare.includes('Choose a category above'), true);
const entered = await page(packagesHref(undefined, slug));
s.check('a service link enters at its category', entered.includes(`value="${categoryId}" selected`), true);
s.check('no card is drawn before the questions', entered.includes('>Choose this package<'), false);
const flow = `service=${serviceId}&package=${packageId}&category=${categoryId}`;
const list = await page(`/find-a-trainer?${flow}`);
s.check('flow list is not served unfiltered', list.includes(made.b.providerId), false);
const open = await page(`/find-a-trainer?service=${serviceId}&package=${packageId}`);
s.check('the list outside the flow is unchanged', open.includes(made.b.providerId), true);
const profile = await page(`/trainer-profile?id=${made.a.providerId}&${flow}`);
s.check('profile carries the flow to booking', profile.includes(`category=${categoryId}&amp;service=${serviceId}`), true);

s.section('sign-in comes back to the category');
const back = packagesHref(categoryId);
s.check('round trip', afterLoginPath(loginHref(back).replace('/login', '')), back);
for (const bad of ['https://evil.test', '//evil.test/packages?x', '/dashboard', '']) {
  s.check(`next=${bad} refused`, afterLoginPath(`?next=${encodeURIComponent(bad)}`), '/dashboard');
}

s.section('the questions form');
await s.loginCustomer();
const ask = async (stage) => (await s.call('GET', `/app/questions?stage=${stage}&categoryId=${categoryId}`, undefined, 200, 'customer'))?.data ?? [];
const pre = await ask('BEFORE_TRAINER');
const post = await ask('AFTER_BOOKING');
s.check('first booking: the forms open blank', [previousValues(pre), previousValues(post)], [{}, {}]);
s.check('nothing answered: every question named', Object.keys(validateAnswers(pre, {})).length, pre.length);
const fill = (rows, choice) => Object.fromEntries(rows.map((q) => [q.id, { choice, text: 'Smoke', picked: q.options.slice(0, 2) }]));
const no = fill(pre, 'No');
s.check('complete', validateAnswers(pre, no), {});
s.check('all No restricts nobody', allowedTiers(restricting(pre, no)), null);
const details = pre.find((q) => q.answerType === 'YES_NO_DETAILS');
s.check('Yes without details is refused', Object.keys(validateAnswers(pre, { ...no, [details.id]: { choice: 'Yes', text: ' ', picked: [] } })), [details.id]);
s.check('None clears the rest', toggleOption(['A', 'B'], 'None of the above'), ['None of the above']);

s.section('a restricting Yes, posted as the site builds it');
const limiting = pre.find((q) => q.allowedExperienceOptions.length);
const yes = { ...no, [limiting.id]: { choice: 'Yes', text: 'Smoke', picked: [] } };
const held = restricting(pre, yes);
s.check('the allowed tier is kept', allowedTiers(held).includes(TIER_4), true);
const found = (await s.call('GET', `/providers?serviceId=${serviceId}&questionIds=${held.map((q) => q.id).join(',')}&limit=1`, undefined, 200, 'none'))?.data ?? [];
s.check('only the qualified trainer', found.map((p) => p.id), [made.a.providerId]);
const address = await s.call('POST', '/app/customer/addresses', { label: 'Home', line1: `${stamp} Flow Road`, pincode: made.extra.pin }, 201, 'customer');
addressIds.push(address?.data?.id);
const body = { serviceId, packageId, addressId: address?.data?.id, sessionDate: day(3), fromMinute: 540, source: 'WEBSITE', answers: toAnswers(pre, yes) };
await s.call('POST', '/app/customer/bookings', { ...body, instructorId: made.b.providerId }, 400, 'customer');
const booked = await s.call('POST', '/app/customer/bookings', { ...body, instructorId: made.a.providerId }, 201, 'customer');
bookingIds.push(booked?.data?.id);

s.section('after the booking');
const answered = async () => (await s.call('GET', `/app/customer/bookings/${booked?.data?.id}`, undefined, 200, 'customer'))?.data?.afterBookingAnswered;
s.check('still to answer', await answered(), false);
const postSent = toAnswers(post, fill(post, 'Yes'));
await s.call('POST', `/app/bookings/${booked?.data?.id}/answers`, { answers: postSent }, 201, 'customer');
s.check('answered', await answered(), true);

s.section('booking the category again: the forms open filled in');
const preAgain = await ask('BEFORE_TRAINER');
const opened = previousValues(preAgain);
s.check('complete as it opens', validateAnswers(preAgain, opened), {});
s.check('unchanged, it sends the same answers', toAnswers(preAgain, opened), toAnswers(pre, yes));
s.check('the earlier Yes narrows the trainers again', restricting(preAgain, opened).map((q) => q.id), held.map((q) => q.id));
const edited = { ...opened, [limiting.id]: { ...opened[limiting.id], choice: 'No' } };
s.check('edited to No, it does not', allowedTiers(restricting(preAgain, edited)), null);
const postAgain = await ask('AFTER_BOOKING');
s.check('after-booking questions too', toAnswers(postAgain, previousValues(postAgain)), postSent);

await s.cleanup((db) => removePair(db, made, addressIds.filter(Boolean), bookingIds.filter(Boolean), []));
s.done();
