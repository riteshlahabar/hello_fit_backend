import { resolveRange } from './report-range';
import type { BookingRangeRow, ReportsRepository } from './reports.repository';
import { ReportsService } from './reports.service';

jest.mock('../../prisma/prisma.service', () => ({ PrismaService: class {} }));

/** One booking per instant, each with its own session count and money. */
const bookedAt = (instants: string[]) =>
  instants.map((instant, i) => ({
    createdAt: new Date(instant),
    sessionCount: i + 1,
    grossAmount: 1000 * (i + 1),
    discount: 100,
    payable: 1000 * (i + 1) - 100,
  })) as unknown as BookingRangeRow[];

/** Cuts and totals the rows by the window it is given, as Postgres does. */
function serviceWith(rows: BookingRangeRow[]) {
  const within = (from: Date, to: Date) =>
    rows.filter((row) => row.createdAt >= from && row.createdAt < to);
  const sum = (kept: BookingRangeRow[], key: Exclude<keyof BookingRangeRow, 'createdAt'>) =>
    kept.reduce((total, row) => total + Number(row[key]), 0);

  return new ReportsService({
    bookingsInRange: async (from: Date, to: Date) => within(from, to),
    bookingTotals: async (from: Date, to: Date) => {
      const kept = within(from, to);

      return {
        _count: { _all: kept.length },
        _sum: {
          sessionCount: sum(kept, 'sessionCount'),
          grossAmount: sum(kept, 'grossAmount'),
          discount: sum(kept, 'discount'),
          payable: sum(kept, 'payable'),
        },
      };
    },
  } as unknown as ReportsRepository);
}

describe('bookings report, India days', () => {
  const query = { from: '2026-11-10', to: '2026-11-12' };
  const range = resolveRange(query);

  const report = () =>
    serviceWith(
      bookedAt([
        new Date(range.start.getTime() - 1).toISOString(), // 09-11, outside
        '2026-11-09T18:30:00.000Z', // 10-11 00:00, first instant of the range
        '2026-11-10T18:40:00.000Z', // 11-11 00:10
        '2026-11-10T23:59:00.000Z', // 11-11 05:29
        '2026-11-11T00:01:00.000Z', // 11-11 05:31
        '2026-11-12T18:29:59.999Z', // 12-11 23:59, last instant of the range
        range.end.toISOString(), // 13-11, outside
      ]),
    ).bookings(query);

  it('puts every booking on the row of its India day', async () => {
    const { rows } = await report();

    expect(rows.map((row) => [row.date, row.bookings])).toEqual([
      ['10-11-2026', 1],
      ['11-11-2026', 3],
      ['12-11-2026', 1],
    ]);
  });

  it('has rows that add up to the total', async () => {
    const { rows, totals } = await report();

    expect(totals.bookings).toBe(5);
    for (const key of ['bookings', 'sessions', 'gross', 'discount', 'net'] as const) {
      expect(rows.reduce((sum, row) => sum + row[key], 0)).toBe(totals[key]);
    }
  });
});
