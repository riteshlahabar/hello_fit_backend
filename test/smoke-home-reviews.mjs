/**
 * Customer reviews on the website home page (PDF US-A10, client 24-12-2026):
 * a published review shows there only once an admin ticks it, and leaves when
 * it is unticked, hidden, reported or edited. Plus the Customer Reviews
 * filters, sort and export.
 *
 *   npm run smoke:home-reviews
 */
import ExcelJS from 'exceljs';
import { BASE, smoke } from './smoke-harness.mjs';
import {
  PRIVATE_NOTE,
  createReviewWorld,
  removeReviewWorld,
  withSupportAgent,
} from './review-home-fixture.mjs';

const s = smoke();
const { mobile } = await s.loginCustomer();
const w = await s.cleanup((db) =>
  createReviewWorld(db, { mobile, name: 'Asmita Testsurname', sessions: 5 }),
);

const scores = [{ slug: 'punctuality', score: 5 }, { slug: 'knowledge', score: 4 }];
const submit = async (i, overallRating, comment) => {
  const r = await s.call('POST', '/app/customer/reviews',
    { sessionId: w.sessionIds[i], overallRating, comment, criteria: scores }, 201, 'customer');
  return r?.data?.id;
};
const list = async (extra = '') =>
  (await s.call('GET', `/admin/reviews?direction=CUSTOMER_TO_INSTRUCTOR&q=${w.code}${extra}`))?.data ?? [];
const row = async (id) => (await list()).find((r) => r.id === id);
const website = async () => {
  const all = (await s.call('GET', '/content/home-reviews', undefined, 200, 'none'))?.data ?? [];
  return all.filter((r) => r.serviceName === w.serviceName);
};
const tick = async (id, onHomePage, expect = 200, updatedAt) =>
  s.call('PATCH', `/admin/reviews/${id}/home-page`,
    { onHomePage, updatedAt: updatedAt ?? (await row(id))?.updatedAt }, expect);
const download = (query) =>
  fetch(`${BASE}/admin/reviews/export?${query}`, { headers: { authorization: `Bearer ${s.getToken()}` } });

try {
  await s.withAdmin(async () => {
    const plain = await submit(0, 5, '=HYPERLINK("x") योग सत्र खूप छान होते');
    const second = await submit(1, 4, '<b>Lovely</b> session');
    const silent = await submit(2, 5);
    const flagged = await submit(3, 1, 'Not what I expected');
    const last = await submit(4, 3, 'Fine for a first try');

    s.section('nothing shows until an admin ticks it');
    s.check('website has none', (await website()).length, 0);
    const first = await row(plain);
    s.check('published, and not on the home page', [first?.state, first?.onHomePage, first?.homeBlockedReason], ['PUBLISHED', false, null]);
    s.check('the row names the service', first?.serviceName, w.serviceName);

    s.section('ticked');
    s.check('answer says so', (await tick(plain, true))?.data?.onHomePage, true);
    await tick(second, true);
    await tick(second, true); // twice is harmless
    const shown = await website();
    s.check('newest tick first', shown.map((r) => r.rating), [4, 5]);
    s.check('only the four public fields', Object.keys(shown[0] ?? {}).sort(), ['firstName', 'rating', 'serviceName', 'text']);
    s.check('first name only', shown[0]?.firstName, 'Asmita');
    s.check('no surname or note anywhere', /Testsurname|PRIVATE-NOTE|Trainer words/.test(JSON.stringify(shown)), false);

    s.section('what cannot be ticked');
    await tick(silent, true, 400);
    await tick(flagged, true, 400);
    const trainerSide = (await s.call('GET', `/admin/reviews?direction=INSTRUCTOR_TO_CUSTOMER&q=${w.code}`))?.data?.[0];
    s.check('the private note is on the internal screen', trainerSide?.confidentialNote, PRIVATE_NOTE);
    await tick(trainerSide?.id, true, 400, trainerSide?.updatedAt);
    await tick(plain, 'false', 400);
    await s.call('PATCH', `/admin/reviews/${plain}/home-page`, { onHomePage: true }, 400);
    await tick('00000000-0000-4000-8000-000000000000', true, 404, first?.updatedAt);

    s.section('filters and sort');
    s.check('on home page', (await list('&onHomePage=true')).map((r) => r.id).sort(), [plain, second].sort());
    s.check('not on home page', (await list('&onHomePage=false')).length, 3);
    s.check('stars and state together', (await list('&rating=1&state=FLAGGED')).map((r) => r.id), [flagged]);
    s.check('lowest rating first', (await list('&sortBy=rating&sortDir=asc')).map((r) => r.overallRating), [1, 3, 4, 5, 5]);
    const paged = [...(await list('&limit=2&page=1')), ...(await list('&limit=2&page=2')), ...(await list('&limit=2&page=3'))];
    s.check('paging repeats nothing', new Set(paged.map((r) => r.id)).size, 5);
    await s.call('GET', '/admin/reviews?sortBy=authorId', undefined, 400);

    s.section('export');
    const csv = await (await download(`format=csv&q=${w.code}&direction=INSTRUCTOR_TO_CUSTOMER`)).text();
    s.check('customer reviews only, header and 5 rows', csv.trim().split(/\r?\n/).length, 6);
    s.check('no private note, no trainer review', /PRIVATE-NOTE|Trainer words/.test(csv), false);
    s.check('a formula is plain text', csv.includes(`'=HYPERLINK`), true);
    s.check('Marathi survives', csv.includes('योग सत्र'), true);
    const book = new ExcelJS.Workbook();
    await book.xlsx.load(await (await download(`format=xlsx&q=${w.code}&onHomePage=true`)).arrayBuffer());
    const sheet = book.worksheets[0];
    s.check('XLSX has the filtered rows', sheet.rowCount, 3);
    s.check('XLSX columns', sheet.getRow(1).values.slice(1), ['Date', 'Booking', 'Customer', 'Trainer', 'Service', 'Rating', 'Comment', 'State', 'On home page']);
    s.check('XLSX date and flag', [/^\d{2}-\d{2}-2\d{3}$/.test(sheet.getRow(2).getCell(1).value), sheet.getRow(2).getCell(9).value], [true, 'Yes']);
    s.check('XLS answers as the shared helper does', (await download('format=xls')).status, 400);

    s.section('the customer edits after approval');
    const stale = (await row(second))?.updatedAt;
    await s.call('PATCH', `/app/customer/reviews/${second}`, { comment: 'New words' }, 200, 'customer');
    s.check('it left the home page', (await website()).length, 1);
    s.check('still published for the trainer profile', (await row(second))?.state, 'PUBLISHED');
    s.check('a tick on the old text is refused', s.errorCode(await tick(second, true, 409, stale)), 'REVIEW_CHANGED');
    await tick(second, true);
    s.check('approved again, new words', (await website())[0]?.text, 'New words');

    s.section('reported, then hidden');
    await tick(last, true);
    await s.call('POST', `/app/customer/reviews/${last}/report`, { reason: 'Please check this' }, 201, 'customer');
    s.check('a reported review is not shown', (await website()).some((r) => r.rating === 3), false);
    s.check('and its box says why', typeof (await row(last))?.homeBlockedReason, 'string');
    await s.call('POST', `/admin/reviews/${plain}/hide`, {}, 400);
    await s.call('POST', `/admin/reviews/${plain}/approve`, {}, 400);
    await s.call('POST', `/admin/reviews/${plain}/hide`, { reason: 'Smoke test' }, 201);
    s.check('a hidden review is not shown', (await website()).some((r) => r.rating === 5), false);
    const profile = await s.call('GET', `/instructors/${w.trainer.providerId}/reviews`, undefined, 200, 'none');
    s.check('nor on the trainer profile', (profile?.data?.reviews ?? []).some((r) => r.id === plain), false);
    await s.call('POST', `/admin/reviews/${plain}/approve`, { reason: 'Smoke test' }, 201);
    s.check('un-hiding does not put it back', (await website()).some((r) => r.rating === 5), false);

    s.section('unticked');
    await tick(second, false);
    s.check('gone from the website', (await website()).length, 0);
    s.check('kept on the trainer profile', (await s.call('GET', `/instructors/${w.trainer.providerId}/reviews`, undefined, 200, 'none'))?.data?.reviews?.some((r) => r.id === second), true);
    const audit = await s.cleanup((db) => db.auditLog.findMany({ where: { entityType: 'Review', entityId: second }, orderBy: { createdAt: 'asc' }, select: { action: true } }));
    s.check('each change is in the audit log', audit.map((a) => a.action), ['review.home_shown', 'review.home_shown', 'review.home_removed']);

    s.section('who may');
    const fresh = (await row(second))?.updatedAt;
    await s.cleanup((db) => withSupportAgent(db, BASE, async (token) => {
      const boss = s.getToken();
      s.setToken('admin', token);
      await s.call('GET', '/admin/reviews');
      await tick(second, true, 403, fresh);
      s.check('export refused', (await download('format=csv')).status, 403);
      s.setToken('admin', boss);
    }));
    await s.call('PATCH', `/admin/reviews/${second}/home-page`, { onHomePage: true, updatedAt: fresh }, 401, 'customer');
    await s.noToken('PATCH', `/admin/reviews/${second}/home-page`, { onHomePage: true, updatedAt: fresh });
    await s.noToken('GET', '/admin/reviews/export?format=csv');
  });
} finally {
  await s.cleanup((db) => removeReviewWorld(db, w));
}

s.done();
