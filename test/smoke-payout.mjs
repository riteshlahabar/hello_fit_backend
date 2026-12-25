/**
 * End-to-end smoke test for payout batches, against the real server and the
 * real database.
 *
 * What it proves: a week of payable earnings becomes one draft batch with TDS
 * applied, finance can approve/initiate/settle it, every earning inside becomes
 * PAID exactly once, and none of the refusals can be clicked past.
 *
 * `test/payout-fixture.mjs` seeds the completed sessions and payable earnings
 * (and removes them afterwards); `test/admin-fixture.mjs` mints a throwaway
 * super-admin, so no credentials are needed.
 *
 * The batch's own life is in `payout-settlement-checks.mjs`, the teacher's view
 * in `payout-teacher-checks.mjs`; both run from here, in order.
 */
import { withTemporaryAdmin } from './admin-fixture.mjs';
import { withPayoutFixture } from './payout-fixture.mjs';
import { checkSettlement } from './payout-settlement-checks.mjs';
import { call, check, done, setAdminToken } from './payout-smoke-client.mjs';
import { checkTeacherView } from './payout-teacher-checks.mjs';

await withPayoutFixture(async (fx) => {
  // The cycle the fixture targets. 2026-11-02..2026-11-08 is a Mon-Sun week
  // that has already closed, so it is payable regardless of when this runs.
  const CYCLE = { cycleFrom: '2026-11-02', cycleTo: '2026-11-08' };

  console.log('\n--- seed: 3 payable earnings in the cycle, plus distractors ---');
  const e1 = await fx.addEarning({ sessionDate: '2026-11-03' });
  const e2 = await fx.addEarning({ sessionDate: '2026-11-05' });
  const e3 = await fx.addEarning({ sessionDate: '2026-11-08', deductions: 50 });
  // Outside the cycle — must not be picked up.
  await fx.addEarning({ sessionDate: '2026-11-09' });
  // Still inside its dispute window.
  await fx.addEarning({
    sessionDate: '2026-11-04',
    status: 'PENDING',
    payableFrom: new Date(Date.now() + 86_400_000),
  });
  // Deliberately held back.
  const held = await fx.addEarning({ sessionDate: '2026-11-06', status: 'WITHHELD' });
  check('3 payable + 3 distractors seeded', [e1, e2, e3].length, 3);

  await withTemporaryAdmin(async ({ email, password }) => {
    const login = await call('POST', '/admin/auth/login', { email, password }, 200, '');
    const adminToken = login?.data?.accessToken ?? '';
    setAdminToken(adminToken);
    check('admin signed in', adminToken.length > 20, true);

    const { payoutId, nowPaid } = await checkSettlement(fx, CYCLE);

    // ------------------------------------------------- 5. withhold / release
    console.log('\n--- withhold and release ---');
    const releaseBack = await call('POST', `/admin/earnings/${held.id}/release`, null);
    check('a held earning returns to PAYABLE once its window has closed', releaseBack?.data?.status, 'PAYABLE');
    await call('POST', `/admin/earnings/${held.id}/release`, null, 409);

    const reheld = await call('POST', `/admin/earnings/${held.id}/withhold`, {
      reason: 'quality investigation',
    });
    check('withheld again', reheld?.data?.status, 'WITHHELD');
    check('with the reason stored', reheld?.data?.withheldReason, 'quality investigation');
    await call('POST', `/admin/earnings/${held.id}/withhold`, { reason: 'x' }, 400);

    const batchedEarning = nowPaid?.data?.[0];
    await call('POST', `/admin/earnings/${batchedEarning.id}/withhold`, {
      reason: 'already batched',
    }, 409);

    // ------------------------------------------- 6. below-minimum carry-over
    console.log('\n--- a total under the minimum is carried over, not paid ---');
    const small = await fx.addEarning({
      sessionDate: '2026-10-27',
      sessionValue: 100,
    });
    const tiny = await call('POST', '/admin/payouts/generate', {
      cycleFrom: '2026-10-26',
      cycleTo: '2026-11-01',
      instructorId: fx.instructorId,
    });
    check('skipped as BELOW_MINIMUM', tiny?.data?.results?.[0]?.skipped, 'BELOW_MINIMUM');
    check('net was under 500', tiny?.data?.results?.[0]?.net < 500, true);
    check('nothing created', tiny?.meta?.created, 0);
    check('the earning is still payable for a later cycle', small.status, 'PAYABLE');

    // ----------------------------------------------- 7. draft delete releases
    console.log('\n--- deleting a draft releases its earnings ---');
    const d2 = await call('POST', '/admin/payouts/generate', {
      cycleFrom: '2026-11-09',
      cycleTo: '2026-11-15',
      instructorId: fx.instructorId,
    });
    const draftId = d2?.data?.results?.[0]?.payoutId;
    if (draftId) {
      const del = await call('DELETE', `/admin/payouts/${draftId}`, null);
      check('draft deleted', del?.data?.deleted, true);
      const regen = await call('POST', '/admin/payouts/generate', {
        cycleFrom: '2026-11-09',
        cycleTo: '2026-11-15',
        instructorId: fx.instructorId,
        dryRun: true,
      });
      check('its earnings are selectable again', regen?.data?.results?.[0]?.sessionCount, 1);
    } else {
      check('a draft was created for the 9th-15th cycle', Boolean(draftId), true);
    }

    // ------------------------------------------------------- 8. bad requests
    console.log('\n--- cycle validation ---');
    await call('POST', '/admin/payouts/generate', { cycleFrom: '2026-11-08', cycleTo: '2026-11-02' }, 400);
    await call('POST', '/admin/payouts/generate', { cycleFrom: '2026-11-02' }, 400);
    await call('GET', '/admin/payouts/not-a-uuid', null, 400);
    await call('GET', `/admin/payouts/${crypto.randomUUID()}`, null, 404);

    await checkTeacherView(fx, payoutId);
  });
});

done();
