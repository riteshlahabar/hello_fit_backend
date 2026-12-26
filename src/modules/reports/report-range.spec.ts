import { rangeDayKeys, rangeMeta, resolveRange } from './report-range';

describe('report range on the wire', () => {
  const range = resolveRange({ from: '2026-10-30', to: '2026-11-02' });

  it('echoes both ends as dd-mm-yyyy', () => {
    expect(rangeMeta(range)).toEqual({
      from: '30-10-2026',
      to: '02-11-2026',
      days: 4,
    });
  });

  it('lists the days in day order across a month end', () => {
    expect(rangeDayKeys(range)).toEqual([
      '30-10-2026',
      '31-10-2026',
      '01-11-2026',
      '02-11-2026',
    ]);
  });
});
