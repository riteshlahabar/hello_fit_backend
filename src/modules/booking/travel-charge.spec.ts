import { DEFAULT_SETTINGS } from '../settings/settings.defaults';
import { travelChargeFor } from './pricing.calculator';

const policy = DEFAULT_SETTINGS.payment;

describe('travelChargeFor', () => {
  it('is free inside the free radius', () => {
    expect(travelChargeFor(5, policy)).toBe(0);
    expect(travelChargeFor(0, policy)).toBe(0);
  });

  it('is free when distance is unknown', () => {
    expect(travelChargeFor(undefined, policy)).toBe(0);
  });

  it('applies the first slab the distance falls into', () => {
    expect(travelChargeFor(8, policy)).toBe(50);
    expect(travelChargeFor(12, policy)).toBe(100);
    expect(travelChargeFor(20, policy)).toBe(150);
  });

  it('applies the slab boundary inclusively', () => {
    expect(travelChargeFor(10, policy)).toBe(50);
  });

  it('falls back to the last slab beyond the final boundary', () => {
    expect(travelChargeFor(40, policy)).toBe(150);
  });
});
