/**
 * The review window job reaches every session nobody wrote about, however many
 * older ones are finished (26-12-2026). The job runs here from `dist`, with
 * the real database and the default settings.
 *
 *   npm run smoke:review-window
 */
import { smoke } from './smoke-harness.mjs';
import { addCompleted, createReviewedWorld, removeReviewedWorld } from './review-standing-world.mjs';
import { ReviewWindowService } from '../dist/modules/review/review-window.service.js';
import { DEFAULT_SETTINGS } from '../dist/modules/settings/settings.defaults.js';

const BATCH = 200;
const DAY = 86_400_000;
const s = smoke();

await s.cleanup(async (db) => {
  const w = await createReviewedWorld(db, String(Date.now()).slice(-9));
  const job = new ReviewWindowService(db, { get: (key) => DEFAULT_SETTINGS[key] }, { tryPublish: async () => ({ published: false }) });
  const ago = (days) => () => new Date(Date.now() - days * DAY);
  const review = (sessionId, authorType, state) => {
    const mine = authorType === 'CUSTOMER';
    return {
      sessionId, bookingId: w.bookingId, authorType, state, overallRating: state === 'EXPIRED' ? 0 : 5,
      authorId: mine ? w.customerId : w.trainerId, subjectId: mine ? w.trainerId : w.customerId,
      subjectType: mine ? 'INSTRUCTOR' : 'CUSTOMER', direction: mine ? 'CUSTOMER_TO_INSTRUCTOR' : 'INSTRUCTOR_TO_CUSTOMER',
    };
  };
  const statesOf = async (sessionId) =>
    (await db.review.findMany({ where: { sessionId }, orderBy: { authorType: 'asc' } })).map((r) => [r.authorType, r.state, r.overallRating]);
  const without = (ids) => db.bookingSession.count({ where: { id: { in: ids }, reviews: { none: {} } } });
  const EXPIRED = [['CUSTOMER', 'EXPIRED', 0], ['INSTRUCTOR', 'EXPIRED', 0]];

  try {
    s.section(`${BATCH + 5} finished sessions in front of the new ones`);
    const finished = await addCompleted(db, w, BATCH + 5, ago(30));
    await db.review.createMany({ data: finished.flatMap((id) => [review(id, 'CUSTOMER', 'EXPIRED'), review(id, 'INSTRUCTOR', 'EXPIRED')]) });
    const [silent, half] = await addCompleted(db, w, 2, ago(9));
    await db.review.create({ data: review(half, 'CUSTOMER', 'PUBLISHED') });
    const [open] = await addCompleted(db, w, 1, ago(DEFAULT_SETTINGS.review.windowDays - 1));

    await job.run();
    s.check('nobody wrote: both sides expired', await statesOf(silent), EXPIRED);
    s.check('one wrote: only the other expired', await statesOf(half), [['CUSTOMER', 'PUBLISHED', 5], ['INSTRUCTOR', 'EXPIRED', 0]]);
    s.check('window still open: untouched', await statesOf(open), []);
    s.check('nothing written twice', await db.review.count({ where: { sessionId: { in: finished } } }), finished.length * 2);

    s.section('more than one batch of new ones');
    const many = await addCompleted(db, w, BATCH + 5, (n) => new Date(Date.now() - 20 * DAY + n * 60_000));
    await job.run();
    s.check('one batch done', await without(many), 5);
    s.check('the oldest first', await without(many.slice(0, BATCH)), 0);
    await Promise.all([job.run(), job.run()]);
    s.check('the rest next time, two jobs at once', await without(many), 0);
    s.check('two rows each', await db.review.count({ where: { sessionId: { in: many } } }), many.length * 2);
  } finally {
    await removeReviewedWorld(db, w);
  }
});

s.done();
