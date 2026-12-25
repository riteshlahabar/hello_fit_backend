/**
 * The admin panel faults the client approved on 24-12-2026: 1 stronger roles,
 * 2 delete then add again, 3 bulk pincodes, 4 question import, 8 the review
 * state filter, 9 retiring an area in use.
 *
 *   npm run smoke:admin-fixes
 */
import { BASE, randomMobile, smoke } from './smoke-harness.mjs';
import { assertImport } from './admin-fixes-import.mjs';
import { assertCoupon, assertReAdd } from './admin-fixes-readd.mjs';
import { assertRoles } from './admin-fixes-roles.mjs';
import { createReviewWorld, removeReviewWorld } from './review-home-fixture.mjs';

const s = Object.assign(smoke(), { base: BASE });
const tag = String(Date.now()).slice(-7);

/** Every state a trainer's review can be in, over two pages each. */
async function assertReviewStates() {
  s.section('8. Trainer Reviews by state');
  const { mobile } = await s.loginCustomer(randomMobile());
  const world = await s.cleanup((db) => createReviewWorld(db, { mobile, name: `Fix ${tag}`, sessions: 10 }));
  try {
    const states = ['PENDING', 'SUBMITTED', 'PUBLISHED', 'HIDDEN', 'EXPIRED'];
    await s.cleanup(async (db) => {
      const rows = await db.review.findMany({ where: { bookingId: world.bookingId }, orderBy: { createdAt: 'asc' } });
      for (const [i, row] of rows.entries()) {
        await db.review.update({ where: { id: row.id }, data: { state: states[i % 5] } });
      }
    });
    const q = `/admin/reviews?direction=INSTRUCTOR_TO_CUSTOMER&q=${world.code}&limit=1`;
    for (const state of states) {
      const pages = await Promise.all([1, 2].map((page) => s.call('GET', `${q}&state=${state}&page=${page}`)));
      s.check(`${state}: two rows, one a page`, pages.map((p) => [p?.data?.length, p?.data?.[0]?.state, p?.meta?.total, p?.meta?.pages]), [[1, state, 2, 2], [1, state, 2, 2]]);
      s.check(`${state}: not the same row twice`, pages[0]?.data?.[0]?.id !== pages[1]?.data?.[0]?.id, true);
    }
    s.check('all of them without a state', (await s.call('GET', q))?.meta?.total, 10);
    await s.call('GET', `${q}&state=GONE`, undefined, 400);
  } finally {
    await s.cleanup((db) => removeReviewWorld(db, world));
  }
}

await s.withAdmin(async () => {
  await assertRoles(s, tag);
  await assertReAdd(s, tag);
  await assertCoupon(s, tag);
  await assertImport(s, tag);
  await assertReviewStates();
});

s.done();
