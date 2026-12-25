import { buildStatement, type StatementLine } from './payout.calculator';
import { parseCalendarDate } from '../../common/dates/calendar';

const day = (iso: string) => parseCalendarDate(iso);

describe('buildStatement', () => {
  const line = (over: Partial<StatementLine> = {}): StatementLine => ({
    sessionId: 's1',
    sessionDate: day('2026-11-03'),
    serviceName: 'Hatha Yoga — 60 min',
    sessionValue: 1000,
    commissionAmount: 250,
    deductions: 0,
    netAmount: 750,
    ...over,
  });

  it('totals the lines rather than trusting a stored total', () => {
    const s = buildStatement({
      cycle: { from: day('2026-11-02'), to: day('2026-11-08') },
      lines: [line(), line({ sessionId: 's2' }), line({ sessionId: 's3' })],
      tds: 225,
      tdsPercent: 10,
    });
    expect(s.sessionCount).toBe(3);
    expect(s.gross).toBe(2250);
    expect(s.net).toBe(2025);
  });

  it('subtracts per-line deductions as well as TDS', () => {
    const s = buildStatement({
      cycle: { from: day('2026-11-02'), to: day('2026-11-08') },
      lines: [line({ deductions: 50, netAmount: 700 })],
      tds: 70,
      tdsPercent: 10,
    });
    expect(s.gross).toBe(700);
    expect(s.deductions).toBe(50);
    expect(s.net).toBe(580);
  });

  it('never goes negative, however large the deductions', () => {
    const s = buildStatement({
      cycle: { from: day('2026-11-02'), to: day('2026-11-08') },
      lines: [line({ netAmount: 100, deductions: 500 })],
      tds: 10,
      tdsPercent: 10,
    });
    expect(s.net).toBe(0);
  });

  it('carries the stored TDS percentage, not the current policy', () => {
    // A settled payout must not restate itself when the policy changes.
    const s = buildStatement({
      cycle: { from: day('2026-11-02'), to: day('2026-11-08') },
      lines: [line()],
      tds: 37.5,
      tdsPercent: 5,
    });
    expect(s.tdsPercent).toBe(5);
    expect(s.net).toBe(712.5);
  });

  it('handles an empty cycle', () => {
    const s = buildStatement({
      cycle: { from: day('2026-11-02'), to: day('2026-11-08') },
      lines: [],
      tds: 0,
      tdsPercent: 10,
    });
    expect(s).toMatchObject({ sessionCount: 0, gross: 0, net: 0 });
  });

  it('rounds to paise, not to a floating-point artefact', () => {
    const s = buildStatement({
      cycle: { from: day('2026-11-02'), to: day('2026-11-08') },
      lines: [line({ netAmount: 0.1 }), line({ sessionId: 's2', netAmount: 0.2 })],
      tds: 0,
      tdsPercent: 10,
    });
    expect(s.gross).toBe(0.3);
  });
});
