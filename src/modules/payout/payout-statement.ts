import { buildStatement, type StatementLine } from './payout.calculator';

/**
 * The TDS percentage is back-derived from the stored amounts rather than read
 * from current settings, so a settled statement never restates itself when
 * the policy changes.
 */
export function statementFrom(payout: {
  cycleFrom: Date;
  cycleTo: Date;
  gross: unknown;
  tds: unknown;
  items: Array<{
    amount: unknown;
    earning: {
      sessionValue: unknown;
      commissionAmount: unknown;
      deductions: unknown;
      netAmount: unknown;
      session: {
        id: string;
        sessionDate: Date;
        service: { name: string };
      };
    };
  }>;
}) {
  const gross = Number(payout.gross);
  const tds = Number(payout.tds);

  const lines: StatementLine[] = payout.items.map((item) => ({
    sessionId: item.earning.session.id,
    sessionDate: item.earning.session.sessionDate,
    serviceName: item.earning.session.service.name,
    sessionValue: Number(item.earning.sessionValue),
    commissionAmount: Number(item.earning.commissionAmount),
    deductions: Number(item.earning.deductions),
    netAmount: Number(item.earning.netAmount),
  }));

  return buildStatement({
    cycle: { from: payout.cycleFrom, to: payout.cycleTo },
    lines,
    tds,
    tdsPercent: gross > 0 ? Math.round((tds / gross) * 10000) / 100 : 0,
  });
}
