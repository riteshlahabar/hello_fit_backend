import { PayoutCycleService } from './payout-cycle.service';
import { PayoutDraftService } from './payout-draft.service';
import { PayoutGenerationService } from './payout-generation.service';
import { DEFAULT_SETTINGS } from '../settings/settings.defaults';
import { formatCalendarDate, parseCalendarDate } from '../../common/dates/calendar';
import { Ledger, type Row } from '../../../test/payout-ledger-fixture';
import type { AuditService } from '../audit/audit.service';
import type { SettingsService } from '../settings/settings.service';
import type { PayoutEarningRepository } from './payout-earning.repository';
import type { PayoutReadRepository } from './payout-read.repository';
import type { PayoutRepository } from './payout.repository';

jest.mock('../../prisma/prisma.service', () => ({ PrismaService: class {} }));

const HOUR = 3_600_000;

/** An earning whose session ended at 18:00 IST, payable 48 hours later. */
const earning = (id: string, sessionDate: string, net = 750): Row => ({
  id,
  sessionDate,
  net,
  payableFrom: new Date(
    parseCalendarDate(sessionDate).getTime() + 12.5 * HOUR + 48 * HOUR,
  ).toISOString(),
});

function setUp(rows: Row[]) {
  const ledger = new Ledger(rows);
  const settings = { get: () => DEFAULT_SETTINGS.payout } as unknown as SettingsService;
  const earnings = ledger as unknown as PayoutEarningRepository;
  const service = new PayoutGenerationService(
    earnings,
    new PayoutCycleService(settings),
    new PayoutDraftService(
      ledger as unknown as PayoutRepository,
      ledger as unknown as PayoutReadRepository,
      earnings,
      settings,
    ),
    { record: jest.fn() } as unknown as AuditService,
  );
  /** The Monday job, or finance pressing Generate, at 09:00 IST on `day`. */
  const runOn = (day: string, dto = {}) => {
    jest.setSystemTime(new Date(`${day}T09:00:00+05:30`));
    return service.generateForCycle(dto);
  };
  return { ledger, runOn };
}

describe('the weekly payout run', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it('pays a Sunday session in the next week’s run', async () => {
    const { ledger, runOn } = setUp([
      earning('thu', '2026-11-05'),
      earning('sun', '2026-11-08'),
    ]);

    await runOn('2026-11-09');
    expect(ledger.payouts.map((p) => p.items)).toEqual([['thu']]);

    const { cycle } = await runOn('2026-11-16');
    expect(ledger.payouts.map((p) => p.items)).toEqual([['thu'], ['sun']]);
    expect(formatCalendarDate(cycle.from)).toBe('2026-11-09');
    expect(formatCalendarDate(cycle.to)).toBe('2026-11-15');
  });

  it('adds up totals under the minimum until they reach it', async () => {
    const { ledger, runOn } = setUp([
      earning('week 1', '2026-11-03', 300),
      earning('week 2', '2026-11-10', 300),
    ]);

    const first = await runOn('2026-11-09');
    expect(first.results[0].skipped).toBe('BELOW_MINIMUM');
    expect(ledger.payouts).toEqual([]);

    await runOn('2026-11-16');
    expect(ledger.payouts.map((p) => [p.items, p.net])).toEqual([
      [['week 1', 'week 2'], 540],
    ]);
  });

  it('leaves an older earning for the next cycle when this one has its payout', async () => {
    const { ledger, runOn } = setUp([
      earning('thu', '2026-11-05'),
      earning('sun', '2026-11-08'),
    ]);
    await runOn('2026-11-09');

    // Wednesday: the Sunday session is payable now, but the cycle is taken.
    const again = await runOn('2026-11-11');
    expect(again.results[0].skipped).toBe('ALREADY_EXISTS');
    expect(ledger.payouts).toHaveLength(1);
  });

  it('pays nothing twice when it runs twice, or two runs overlap', async () => {
    const { ledger, runOn } = setUp([
      earning('mon', '2026-11-02'),
      earning('tue', '2026-11-03'),
    ]);

    const runs = await Promise.all([runOn('2026-11-09'), runOn('2026-11-09')]);
    await runOn('2026-11-09');

    expect(ledger.payouts.map((p) => p.items)).toEqual([['mon', 'tue']]);
    const skipped = runs.map((r) => r.results[0].skipped);
    expect(skipped).toHaveLength(2);
    expect(skipped).toEqual(expect.arrayContaining(['ALREADY_EXISTS', undefined]));
  });

  it('takes a deleted draft’s earnings into a later run', async () => {
    const { ledger, runOn } = setUp([earning('mon', '2026-11-02')]);
    await runOn('2026-11-09');
    ledger.deleteDraft(ledger.payouts[0].id);

    await runOn('2026-11-16');
    expect(ledger.payouts.map((p) => p.items)).toEqual([['mon']]);
  });

  it('counts only the dates finance gives', async () => {
    const { ledger, runOn } = setUp([
      earning('older', '2026-10-28'),
      earning('inside', '2026-11-04'),
    ]);

    await runOn('2026-11-20', { cycleFrom: '2026-11-02', cycleTo: '2026-11-08' });
    expect(ledger.payouts.map((p) => p.items)).toEqual([['inside']]);
  });

  it('shows in a dry run what the run then does', async () => {
    const { ledger, runOn } = setUp([
      earning('older', '2026-10-25'),
      earning('mon', '2026-11-02'),
    ]);

    const dry = await runOn('2026-11-09', { dryRun: true });
    expect(ledger.payouts).toEqual([]);
    const real = await runOn('2026-11-09');

    const figures = ({ sessionCount, net }: (typeof dry.results)[number]) => [sessionCount, net];
    expect(dry.results.map(figures)).toEqual([[2, 1350]]);
    expect(real.results.map(figures)).toEqual([[2, 1350]]);
  });
});
