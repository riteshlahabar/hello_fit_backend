import { DEFAULT_SETTINGS } from '../settings/settings.defaults';
import { RefundRefused } from './gateway/payment-gateway';
import { failedTry } from './refund-retry';

const policy = DEFAULT_SETTINGS.refundRetry;
const now = new Date('2026-12-26T10:00:00Z');
const no = new RefundRefused('No balance', false);
const lost = new Error('timeout');

const waited = (tries: number, error: unknown = no) => {
  const { nextTryAt } = failedTry(error, tries, policy, now);
  return nextTryAt && (nextTryAt.getTime() - now.getTime()) / 60_000;
};

describe('failedTry', () => {
  it('waits longer after every try, and stops after the last', () => {
    expect([1, 2, 3, 4, 5, 6, 7, 8].map((n) => waited(n))).toEqual([
      5, 30, 120, 360, 1440, 2880, null, null,
    ]);
  });

  it('repeats the last pause when there are more tries than pauses', () => {
    const { nextTryAt } = failedTry(no, 4, { ...policy, pausesMinutes: [5, 10] }, now);
    expect(nextTryAt).toEqual(new Date('2026-12-26T10:10:00Z'));
  });

  it('never waits for nothing when no pause is set', () => {
    const { nextTryAt } = failedTry(no, 1, { ...policy, pausesMinutes: [] }, now);
    expect(nextTryAt).toEqual(new Date('2026-12-26T10:15:00Z'));
  });

  it('does not try a final refusal again', () => {
    const outcome = failedTry(new RefundRefused('Refunded', true), 1, policy, now);
    expect(outcome).toEqual({ nextTryAt: null, isUnsure: false, reason: 'Refunded' });
  });

  it('is unsure of the money after anything but a refusal', () => {
    expect(failedTry(no, 1, policy, now).isUnsure).toBe(false);
    expect(failedTry(lost, 1, policy, now)).toMatchObject({
      isUnsure: true,
      reason: 'timeout',
    });
  });

  it('says so at the end, so nobody pays it a second time by hand', () => {
    const { reason } = failedTry(lost, 7, policy, now);
    expect(reason).toMatch(/may have gone out: check there/);
    expect(failedTry(no, 7, policy, now).reason).toBe('No balance');
  });
});
