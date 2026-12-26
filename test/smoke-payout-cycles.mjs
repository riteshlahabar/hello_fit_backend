/**
 * What the automatic payout run (no dates given) picks up, and that nothing is
 * paid twice (client, 25-12-2026).
 *
 *   npm run smoke:payout-cycles
 *
 * The server's own clock decides the cycle, so a week passes here by moving the
 * teacher's sessions and payouts seven days back. The scheduled jobs need not
 * run: `release` does what the hourly PENDING -> PAYABLE job does.
 */
import { smoke } from './smoke-harness.mjs';
import { withPayoutFixture } from './payout-fixture.mjs';

const DAY = 86_400_000;
const s = smoke();

await withPayoutFixture(async (fx) => {
  const { prisma: db, instructorId } = fx;
  const mine = { instructorId };
  const made = new Set();

  const generate = async (body = {}) => {
    const answer = await s.call('POST', '/admin/payouts/generate', { instructorId, ...body });
    const result = answer?.data?.results?.[0];
    if (result?.payoutId) made.add(result.payoutId);
    return { ...result, cycle: answer?.data?.cycle, meta: answer?.meta };
  };
  const step = async (id, action, body = {}) => s.call('POST', `/admin/payouts/${id}/${action}`, body);
  const itemsOf = (payoutId) => db.payoutItem.count({ where: { payoutId } });
  const payouts = () => db.payout.count({ where: mine });
  const statusOf = async (id) => (await db.earning.findUnique({ where: { id } }))?.status;
  const release = () => db.earning.updateMany({
    where: { ...mine, status: 'PENDING', payableFrom: { lte: new Date() } }, data: { status: 'PAYABLE' },
  });

  /** Everything of this teacher's becomes a week older. */
  async function aWeekPasses() {
    const back = (date) => new Date(date.getTime() - 7 * DAY);
    for (const e of await db.earning.findMany({ where: mine, include: { session: true } })) {
      await db.bookingSession.update({ where: { id: e.sessionId }, data: { sessionDate: back(e.session.sessionDate) } });
      if (e.payableFrom) await db.earning.update({ where: { id: e.id }, data: { payableFrom: back(e.payableFrom) } });
    }
    for (const p of await db.payout.findMany({ where: mine })) {
      await db.payout.update({ where: { id: p.id }, data: { cycleFrom: back(p.cycleFrom), cycleTo: back(p.cycleTo) } });
    }
    await release();
  }
  async function startAgain() {
    await db.payout.deleteMany({ where: mine });
    await db.earning.deleteMany({ where: mine });
  }

  await s.withAdmin(async () => {
    const { cycle } = await generate({ dryRun: true });
    const sunday = new Date(cycle.to).getTime();
    /** A session `before` days ahead of the closed cycle's last day. */
    const earned = (before, more = {}) =>
      fx.addEarning({ sessionDate: new Date(sunday - before * DAY).toISOString().slice(0, 10), ...more });
    const windowOpen = { status: 'PENDING', payableFrom: new Date(Date.now() + DAY) };

    s.section('a Sunday session is paid by the next week’s run');
    await earned(3);
    const sun = await earned(0, windowOpen);
    const first = await generate();
    s.check('its own week pays only the Thursday', [first.sessionCount, await itemsOf(first.payoutId)], [1, 1]);
    await aWeekPasses();
    const next = await generate();
    s.check('the next run pays the Sunday', [next.skipped, next.sessionCount, next.net], [undefined, 1, 675]);
    const detail = (await s.call('GET', `/admin/payouts/${next.payoutId}`))?.data;
    s.check('the payout keeps its cycle dates', [detail?.cycleFrom, detail?.cycleTo], [cycle.from, cycle.to]);
    s.check('and its statement shows the session', detail?.statement?.net, 675);
    s.check('in one payout', (await db.payoutItem.count({ where: { earningId: sun.id } })), 1);

    s.section('an older earning waits while the cycle has its payout');
    const late = await earned(9);
    s.check('not in this cycle', (await generate()).skipped, 'ALREADY_EXISTS');
    await aWeekPasses();
    s.check('but in the next', [(await generate()).sessionCount, await db.payoutItem.count({ where: { earningId: late.id } })], [1, 1]);

    s.section('two weeks under 500 are paid together');
    await startAgain();
    await earned(2, { sessionValue: 400 });
    const small = await generate();
    s.check('the first week is under the minimum', [small.skipped, small.net], ['BELOW_MINIMUM', 270]);
    await aWeekPasses();
    await earned(2, { sessionValue: 400 });
    const dry = await generate({ dryRun: true });
    s.check('the dry run shows both', [dry.skipped, dry.sessionCount, dry.net], [undefined, 2, 540]);
    const everyone = await s.call('POST', '/admin/payouts/generate', { dryRun: true });
    s.check('so does a run for everyone', everyone?.data?.results?.find((r) => r.instructorId === instructorId)?.sessionCount, 2);
    const both = await generate();
    s.check('the run does the same', [both.sessionCount, both.net, both.meta?.created], [2, 540, 1]);

    s.section('explicit dates count only themselves');
    await startAgain();
    const older = await earned(8);
    await earned(1);
    const week = { cycleFrom: cycle.from.slice(0, 10), cycleTo: cycle.to.slice(0, 10) };
    s.check('one session', (await generate(week)).sessionCount, 1);
    s.check('the older one is still unpaid', await db.payoutItem.count({ where: { earningId: older.id } }), 0);

    s.section('the job twice, and runs at the same moment');
    for (let round = 0; round < 5; round += 1) {
      await startAgain();
      for (const before of [1, 2, 9]) await earned(before);
      const wide = { cycleFrom: '2026-01-01', cycleTo: week.cycleTo };
      const runs = await Promise.all([generate(), generate(), generate(wide), generate()]);
      await generate();
      const items = await db.payoutItem.findMany({ where: { payout: mine }, select: { earningId: true } });
      s.check(`round ${round}: one run pays`, runs.filter((r) => r.payoutId && !r.skipped).length, 1);
      s.check(`round ${round}: one payout, each earning once`, [await payouts(), items.length, new Set(items.map((i) => i.earningId)).size], [1, 3, 3]);
    }

    s.section('a deleted draft is paid by a later run');
    await startAgain();
    await earned(1);
    await s.call('DELETE', `/admin/payouts/${(await generate()).payoutId}`);
    await aWeekPasses();
    const again = await generate();
    s.check('paid now', again.sessionCount, 1);

    s.section('a failed payout keeps its earnings until it is retried');
    const held = (await db.payoutItem.findFirst({ where: { payoutId: again.payoutId } })).earningId;
    await step(again.payoutId, 'approve');
    await step(again.payoutId, 'initiate');
    const failed = await step(again.payoutId, 'fail', { reason: 'account closed' });
    s.check('the message says so', failed?.message, 'Payout marked failed. Its earnings stay on it: approve it again to retry the transfer.');
    await aWeekPasses();
    s.check('no other run takes them', (await generate()).skipped, 'NOTHING_PAYABLE');
    const hold = await s.call('POST', `/admin/earnings/${held}/withhold`, { reason: 'smoke' }, 409);
    s.check('nor can they be held back', s.errorCode(hold), 'EARNING_ALREADY_BATCHED');
    await step(again.payoutId, 'approve');
    await step(again.payoutId, 'initiate');

    s.section('paid and failed pressed together: one of them counts');
    const press = async (action, body) => {
      const res = await fetch(`${process.env.SMOKE_BASE_URL ?? 'http://localhost:3000/api/v1'}/admin/payouts/${again.payoutId}/${action}`, {
        method: 'POST', body: JSON.stringify(body),
        headers: { 'content-type': 'application/json', authorization: `Bearer ${s.getToken()}` },
      });
      return res.status;
    };
    const pressed = await Promise.all([press('paid', { utr: 'SMOKE1234' }), press('fail', { reason: 'bounced' })]);
    s.check('one goes through', pressed.filter((status) => status === 200).length, 1);
    const end = (await db.payout.findUnique({ where: { id: again.payoutId } })).status;
    s.check('payout and earning agree', [end, await statusOf(held)], end === 'PAID' ? ['PAID', 'PAID'] : ['FAILED', 'PAYABLE']);

    s.section('the retry pays the earning, once');
    if (end === 'FAILED') {
      for (const action of ['approve', 'initiate']) await step(again.payoutId, action);
      await step(again.payoutId, 'paid', { utr: 'SMOKE5678' });
    }
    s.check('payout and earning are paid', [(await db.payout.findUnique({ where: { id: again.payoutId } })).status, await statusOf(held)], ['PAID', 'PAID']);
    await s.call('POST', `/admin/payouts/${again.payoutId}/approve`, {}, 400);
    await aWeekPasses();
    s.check('no later run pays it again', [(await generate()).skipped, await db.payoutItem.count({ where: { earningId: held } })], ['NOTHING_PAYABLE', 1]);
  });

  await db.auditLog.deleteMany({ where: { entityId: { in: [...made] } } });
});

s.done();
