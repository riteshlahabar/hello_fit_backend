/**
 * "Send a test" reaches the admin who pressed it and nobody else (26-12-2026).
 * The rows are read before the dispatch cron matters; nothing real is sent.
 *
 *   npm run smoke:admin-test-notification
 */
import { BASE, smoke } from './smoke-harness.mjs';
import { withSupportAgent } from './review-home-fixture.mjs';

const EVENT = 'assignment.cascade_exhausted';
const PATH = '/admin/notifications/test';
const s = smoke();

await s.cleanup(async (db) => {
  const rowsFor = async (where) => [
    await db.inAppNotification.count({ where: { eventKey: EVENT, ...where } }),
    await db.notificationOutbox.count({ where: { eventKey: EVENT, ...where } }),
  ];

  await s.withAdmin(async ({ adminUserId }) => {
    await withSupportAgent(db, BASE, async (token) => {
      const active = await db.adminUser.count({ where: { status: 'ACTIVE', deletedAt: null } });
      s.check('there are other active admins', active > 1, true);
      const others = { adminUserId: { not: adminUserId } };
      const before = await rowsFor(others);

      s.section('the caller only');
      const sent = await s.call('POST', PATH, { eventKey: EVENT, data: { bookingCode: 'HF-TEST' } });
      s.check('push and email queued, one in-app', sent?.data, { queued: 2, inApp: 1 });
      s.check('all to the caller', await rowsFor({ adminUserId }), [1, 2]);
      s.check('none to anybody else', await rowsFor(others), before);
      const inbox = await s.call('GET', '/admin/notifications/inbox?limit=5');
      s.check('it is in the caller\'s bell', inbox?.data?.some((row) => row.eventKey === EVENT), true);

      s.section('refusals');
      await s.call('POST', PATH, { eventKey: 'no.such.event' }, 400);
      await s.noToken('POST', PATH, { eventKey: EVENT });
      s.setToken('instructor', token);
      await s.call('POST', PATH, { eventKey: EVENT }, 403, 'instructor');
      s.check('nothing more written', [await rowsFor({ adminUserId }), await rowsFor(others)], [[1, 2], before]);
    });
  });
});

s.done();
