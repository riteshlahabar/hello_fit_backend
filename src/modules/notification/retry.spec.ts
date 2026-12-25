import { nextAttemptDelayMs, shouldRetry } from './retry';

describe('retry schedule', () => {
  it('backs off exponentially', () => {
    const delays = [1, 2, 3, 4].map(nextAttemptDelayMs);
    expect(delays).toEqual([60_000, 300_000, 1_800_000, 7_200_000]);
  });

  it('holds at the last step rather than growing without bound', () => {
    expect(nextAttemptDelayMs(9)).toBe(nextAttemptDelayMs(4));
  });

  it('retries up to the cap and then stops', () => {
    expect(shouldRetry(1)).toBe(true);
    expect(shouldRetry(4)).toBe(true);
    expect(shouldRetry(5)).toBe(false);
  });
});
