import {
  currentPayoutCycle,
  isPayoutRunDay,
  payoutCycleBack,
} from './payout.calculator';
import { DEFAULT_SETTINGS } from '../settings/settings.defaults';
import { formatCalendarDate, parseCalendarDate } from '../../common/dates/calendar';
import type { PayoutPolicy } from '../settings/settings.defaults';

/** `payoutCycleDay: 1` — Monday. 2026-11-09 is a Monday. */
const policy: PayoutPolicy = { ...DEFAULT_SETTINGS.payout, payoutCycleDay: 1 };

const day = (iso: string) => parseCalendarDate(iso);
const cycleOf = (iso: string, p: PayoutPolicy = policy) => {
  const c = currentPayoutCycle(p, day(iso));
  return `${formatCalendarDate(c.from)}..${formatCalendarDate(c.to)}`;
};

describe('currentPayoutCycle', () => {
  it('pays the seven days ending the day before the run day', () => {
    // Run on Monday 9 Nov -> pays Mon 2 Nov to Sun 8 Nov.
    expect(cycleOf('2026-11-09')).toBe('2026-11-02..2026-11-08');
  });

  it('never includes the run day itself', () => {
    const c = currentPayoutCycle(policy, day('2026-11-09'));
    expect(formatCalendarDate(c.to)).not.toBe('2026-11-09');
  });

  it('holds the same cycle for every day until the next run day', () => {
    // Tue 10th through Sun 15th all still pay the 2nd-8th cycle.
    for (const d of [
      '2026-11-10',
      '2026-11-11',
      '2026-11-12',
      '2026-11-13',
      '2026-11-14',
      '2026-11-15',
    ]) {
      expect(cycleOf(d)).toBe('2026-11-02..2026-11-08');
    }
  });

  it('rolls over on the next run day', () => {
    expect(cycleOf('2026-11-16')).toBe('2026-11-09..2026-11-15');
  });

  it('is always exactly seven days', () => {
    for (const d of ['2026-11-09', '2026-11-12', '2026-03-01', '2027-01-04']) {
      const c = currentPayoutCycle(policy, day(d));
      const days = Math.round((c.to.getTime() - c.from.getTime()) / 86_400_000) + 1;
      expect(days).toBe(7);
    }
  });

  it('never leaves a gap or an overlap between consecutive cycles', () => {
    const first = currentPayoutCycle(policy, day('2026-11-09'));
    const second = currentPayoutCycle(policy, day('2026-11-16'));
    // The day after the first cycle ends is the day the second begins.
    expect(second.from.getTime() - first.to.getTime()).toBe(86_400_000);
  });

  it('honours a different cycle day', () => {
    // Sunday batch. 2026-11-08 is a Sunday -> pays Sun 1 Nov to Sat 7 Nov.
    const sunday = { ...policy, payoutCycleDay: 0 };
    expect(cycleOf('2026-11-08', sunday)).toBe('2026-11-01..2026-11-07');
  });

  it('crosses a month boundary without drifting', () => {
    expect(cycleOf('2026-12-07')).toBe('2026-11-30..2026-12-06');
  });

  it('crosses a year boundary without drifting', () => {
    expect(cycleOf('2027-01-04')).toBe('2026-12-28..2027-01-03');
  });
});

describe('payoutCycleBack', () => {
  it('back: 0 is the current cycle', () => {
    const c = payoutCycleBack(policy, day('2026-11-09'), 0);
    expect(formatCalendarDate(c.from)).toBe('2026-11-02');
  });

  it('back: 1 is the week before, with no gap', () => {
    const c = payoutCycleBack(policy, day('2026-11-09'), 1);
    expect(`${formatCalendarDate(c.from)}..${formatCalendarDate(c.to)}`).toBe(
      '2026-10-26..2026-11-01',
    );
  });

  it('walks back across a year boundary', () => {
    const c = payoutCycleBack(policy, day('2027-01-04'), 2);
    expect(`${formatCalendarDate(c.from)}..${formatCalendarDate(c.to)}`).toBe(
      '2026-12-14..2026-12-20',
    );
  });
});

describe('isPayoutRunDay', () => {
  it('is true only on the configured day', () => {
    expect(isPayoutRunDay(policy, day('2026-11-09'))).toBe(true);
    expect(isPayoutRunDay(policy, day('2026-11-10'))).toBe(false);
  });
});
