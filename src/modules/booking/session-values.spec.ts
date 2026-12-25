import { splitSessionValues } from './pricing.calculator';

describe('splitSessionValues', () => {
  it('splits evenly when it divides cleanly', () => {
    expect(splitSessionValues(600, 3)).toEqual([200, 200, 200]);
  });

  it('appends free sessions at zero', () => {
    expect(splitSessionValues(600, 1, 1)).toEqual([600, 0]);
  });

  it('puts the rounding remainder on the first session and still sums exactly', () => {
    const parts = splitSessionValues(100, 3);
    const total = parts.reduce((a, b) => a + b, 0);

    expect(total).toBe(100);
    expect(parts[0]).toBeGreaterThan(parts[1]);
  });
});
