/**
 * An edited review leaves the average while it is flagged, and a customer's
 * trust score counts one review once (26-12-2026).
 *
 *   npm run smoke:review-standing (needs NODE_ENV=development for devCode)
 */
import { smoke } from './smoke-harness.mjs';
import { addCompleted, createReviewedWorld, removeReviewedWorld } from './review-standing-world.mjs';

const ROUNDS = 5;
const s = smoke();
const CRITERIA = {
  customer: [{ slug: 'punctuality', score: 5 }, { slug: 'knowledge', score: 4 }],
  instructor: [{ slug: 'readiness', score: 5 }, { slug: 'space', score: 4 }],
};

async function signIn(who, mobile) {
  const sent = await s.call('POST', '/auth/otp/send', { mobile }, 200, 'none');
  const seen = await s.call('POST', '/auth/otp/verify', { mobile, code: sent?.data?.devCode }, 200, 'none');
  s.setToken(who, seen?.data?.accessToken);
}

await s.cleanup(async (db) => {
  const w = await createReviewedWorld(db, String(Date.now()).slice(-9));

  const write = async (who, sessionId, overallRating, comment) =>
    (await s.call('POST', `/app/${who}/reviews`, { sessionId, overallRating, comment, criteria: CRITERIA[who] }, 201, who))?.data?.id;
  const edit = async (who, id, body) => (await s.call('PATCH', `/app/${who}/reviews/${id}`, body, 200, who))?.data?.state;
  const approve = (id) => s.call('POST', `/admin/reviews/${id}/approve`, { reason: 'Smoke test' }, 201);
  /** [average, count] as the public profile and as the trainer row say it. */
  const average = async () => {
    const shown = (await s.call('GET', `/instructors/${w.trainerId}/reviews`, undefined, 200, 'none'))?.data;
    const row = await db.instructorProfile.findUnique({ where: { id: w.trainerId } });
    s.check('the profile lists what it counts', shown?.reviews?.length, row.ratingCount);
    return [Number(row.ratingAvg), row.ratingCount];
  };
  const trust = async () => Number((await db.customerProfile.findUnique({ where: { id: w.customerId } })).trustScore);
  const moves = async (sourceReviewId) =>
    (await db.trustEvent.findMany({ where: { sourceReviewId }, orderBy: { createdAt: 'asc' } })).map((e) => Number(e.delta));
  /** Both sides of one session, published together. */
  const both = async (sessionId, ofTrainer, ofCustomer) => ({
    ofCustomer: await write('instructor', sessionId, ofCustomer),
    ofTrainer: await write('customer', sessionId, ofTrainer),
  });

  try {
    await signIn('customer', w.customerMobile);
    await signIn('instructor', w.mobile);
    const [first, second, third, fourth, fifth, ...raced] = await addCompleted(db, w, 5 + ROUNDS);

    await s.withAdmin(async () => {
      s.section('two published sessions');
      const a = await both(first, 5, 5);
      s.check('a first review starts from the neutral 50', await trust(), 56);
      const b = await both(second, 4, 4);
      s.check('average of 5 and 4', await average(), [4.5, 2]);
      s.check('50 + 6 + 3', await trust(), 59);

      s.section('an edit that is flagged leaves the average until approved');
      s.check('a phone number flags it', await edit('customer', b.ofTrainer, { comment: 'Call me on 98765 43210' }), 'FLAGGED');
      s.check('out of the average', await average(), [5, 1]);
      await approve(b.ofTrainer);
      s.check('back in', await average(), [4.5, 2]);
      s.check('one star flags it too', await edit('customer', a.ofTrainer, { overallRating: 1 }), 'FLAGGED');
      s.check('out of the average', await average(), [4, 1]);
      await approve(a.ofTrainer);
      s.check('back with its new rating', await average(), [2.5, 2]);
      s.check('an edit that is not flagged counts at once', [await edit('customer', a.ofTrainer, { overallRating: 3 }), await average()], ['PUBLISHED', [3.5, 2]]);

      s.section('approved again, the trust score stays');
      s.check('flagged for its words', await edit('instructor', a.ofCustomer, { comment: 'What a stupid lift' }), 'FLAGGED');
      await approve(a.ofCustomer);
      s.check('not moved', [await trust(), await moves(a.ofCustomer)], [59, [6]]);
      await s.call('POST', `/admin/reviews/${a.ofCustomer}/hide`, { reason: 'Smoke test' }, 201);
      await approve(a.ofCustomer);
      s.check('nor by hide and approve', [await trust(), await moves(a.ofCustomer)], [59, [6]]);
      await edit('instructor', b.ofCustomer, { overallRating: 1 });
      await approve(b.ofCustomer);
      s.check('a new rating replaces the old one: 50 + 6 - 12', [await trust(), await moves(b.ofCustomer)], [44, [3, -15]]);

      s.section('a score of 0 is a score');
      await db.customerProfile.update({ where: { id: w.customerId }, data: { trustScore: 4 } });
      await both(third, 5, 2);
      s.check('4 - 6 stops at 0', await trust(), 0);
      await both(fourth, 5, 5);
      s.check('0 + 6, not 50 + 6', await trust(), 6);
      await both(fifth, 5, 4);
      s.check('and goes on from there', await trust(), 9);

      s.section(`${ROUNDS} x one review approved four times at once`);
      await db.customerProfile.update({ where: { id: w.customerId }, data: { trustScore: 90 } });
      for (const [n, sessionId] of raced.entries()) {
        const id = await write('instructor', sessionId, 1);
        await write('customer', sessionId, 5);
        await Promise.all([0, 1, 2, 3].map(() => approve(id)));
        s.check(`round ${n}: counted once`, [await trust(), await moves(id)], [90 - 12 * (n + 1), [-12]]);
      }
    });
  } finally {
    await removeReviewedWorld(db, w);
  }
});

s.done();
