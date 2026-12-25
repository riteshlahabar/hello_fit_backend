/**
 * One batch from dry run to PAID, for `smoke-payout.mjs`: generation, the
 * status machine refusals, and the settlement. Returns what the later parts need.
 */
import { call, check } from './payout-smoke-client.mjs';

export async function checkSettlement(fx, CYCLE) {
  // ------------------------------------------------------- 1. dry run
  console.log('\n--- dry run writes nothing ---');
  const dry = await call('POST', '/admin/payouts/generate', {
    ...CYCLE,
    instructorId: fx.instructorId,
    dryRun: true,
  });
  const dryRow = dry?.data?.results?.[0];
  check('3 sessions in the cycle', dryRow?.sessionCount, 3);
  // 750 + 750 + 700 = 2200 gross; TDS 10% = 220; deductions 50.
  check('gross excludes the out-of-cycle and held earnings', dryRow?.gross, 2200);
  check('TDS applied at 10%', dryRow?.tds, 220);
  check('net is gross - TDS - deductions', dryRow?.net, 1930);
  check('nothing was created', dryRow?.payoutId, undefined);

  const empty = await call(
    'GET',
    `/admin/payouts?instructorId=${fx.instructorId}`,
  );
  check('no payout rows exist yet', empty?.meta?.total, 0);

  // ------------------------------------------------------ 2. generate
  console.log('\n--- generate for real ---');
  const gen = await call('POST', '/admin/payouts/generate', {
    ...CYCLE,
    instructorId: fx.instructorId,
  });
  const payoutId = gen?.data?.results?.[0]?.payoutId;
  check('a payout was created', typeof payoutId === 'string', true);
  check('meta reports one created', gen?.meta?.created, 1);

  const detail = await call('GET', `/admin/payouts/${payoutId}`);
  check('starts as DRAFT', detail?.data?.status, 'DRAFT');
  check('3 items', detail?.data?.items?.length, 3);
  check('statement totals match the row', detail?.data?.statement?.net, 1930);
  check('statement session count', detail?.data?.statement?.sessionCount, 3);
  check('TDS percent back-derived', detail?.data?.statement?.tdsPercent, 10);
  check('only APPROVED is allowed next', detail?.data?.allowedTransitions, ['APPROVED']);
  check('rail is flagged manual', detail?.data?.gatewayIsAutomated, false);

  console.log('\n--- generation is idempotent ---');
  const again = await call('POST', '/admin/payouts/generate', {
    ...CYCLE,
    instructorId: fx.instructorId,
  });
  check('re-running skips, not duplicates', again?.data?.results?.[0]?.skipped, 'ALREADY_EXISTS');
  check('still one payout', (await call('GET', `/admin/payouts?instructorId=${fx.instructorId}`))?.meta?.total, 1);

  console.log('\n--- the earnings are still PAYABLE until money moves ---');
  const earnings = await call(
    'GET',
    `/admin/earnings?instructorId=${fx.instructorId}&status=PAYABLE`,
  );
  check('batched earnings have not been marked paid', earnings?.meta?.total, 4);

  // --------------------------------------------- 3. status machine refusals
  console.log('\n--- nothing can be paid before approval ---');
  const early = await call('POST', `/admin/payouts/${payoutId}/paid`, { utr: 'UTR123456' }, 400);
  check('refused with PAYOUT_TRANSITION_INVALID', early?.error?.code, 'PAYOUT_TRANSITION_INVALID');
  check('and says what is allowed', early?.error?.details, ['APPROVED']);
  await call('POST', `/admin/payouts/${payoutId}/initiate`, null, 400);
  await call('POST', `/admin/payouts/${payoutId}/fail`, { reason: 'nope' }, 400);
  await call('POST', `/admin/payouts/${payoutId}/paid`, { utr: 'no spaces allowed!' }, 400);

  // --------------------------------------------------- 4. approve and settle
  console.log('\n--- approve, initiate, settle ---');
  const approved = await call('POST', `/admin/payouts/${payoutId}/approve`, {
    remark: 'smoke test approval',
  });
  check('status APPROVED', approved?.data?.status, 'APPROVED');
  check('approver recorded', typeof approved?.data?.approvedById === 'string', true);
  check('approvedAt stamped', typeof approved?.data?.approvedAt === 'string', true);

  const initiated = await call('POST', `/admin/payouts/${payoutId}/initiate`, null);
  check('manual rail returns INITIATED, not PAID', initiated?.data?.status, 'INITIATED');
  check('and says a human must transfer', initiated?.data?.requiresManualTransfer, true);

  const paid = await call('POST', `/admin/payouts/${payoutId}/paid`, {
    utr: 'HDFC/2026/8891234',
  });
  check('status PAID', paid?.data?.status, 'PAID');
  check('UTR stored', paid?.data?.utr, 'HDFC/2026/8891234');

  console.log('\n--- PAID is terminal, and the earnings settled with it ---');
  const final = await call('GET', `/admin/payouts/${payoutId}`);
  check('no transitions left', final?.data?.allowedTransitions, []);
  await call('POST', `/admin/payouts/${payoutId}/fail`, { reason: 'too late' }, 400);
  await call('DELETE', `/admin/payouts/${payoutId}`, null, 409);

  const nowPaid = await call(
    'GET',
    `/admin/earnings?instructorId=${fx.instructorId}&status=PAID`,
  );
  check('exactly the 3 batched earnings are PAID', nowPaid?.meta?.total, 3);

  const stillPayable = await call(
    'GET',
    `/admin/earnings?instructorId=${fx.instructorId}&status=PAYABLE`,
  );
  check('the out-of-cycle earning is untouched', stillPayable?.meta?.total, 1);

  console.log('\n--- a paid earning cannot then be re-batched ---');
  const rerun = await call('POST', '/admin/payouts/generate', {
    cycleFrom: CYCLE.cycleFrom,
    cycleTo: CYCLE.cycleTo,
    instructorId: fx.instructorId,
    dryRun: true,
  });
  // The cycle already has a payout, so it is skipped before any selection.
  check('cycle already settled', rerun?.data?.results?.[0]?.skipped, 'ALREADY_EXISTS');

  return { payoutId, nowPaid };
}
