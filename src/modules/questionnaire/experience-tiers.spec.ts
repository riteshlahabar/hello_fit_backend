import { DEFAULT_EXPERIENCE } from '../settings/experience.defaults';
import {
  allowedExperienceFor,
  EXPERIENCE_TIER_KEYS,
  labelsToTiers,
  tiersToLabels,
} from './experience-tiers';

const q = (allowedExperienceOptions: string[]) => ({ allowedExperienceOptions });
const P = 'PT_SP_1Y_PLUS';
const E = 'PT_SP_3Y_PLUS';
const S = 'PT_2Y_PLUS';

describe('allowedExperienceFor', () => {
  it('is null (unrestricted) with no Yes, or only Yes to empty lists', () => {
    expect(allowedExperienceFor([])).toBeNull();
    expect(allowedExperienceFor([q([]), q([])])).toBeNull();
  });

  it('is the one list when one restricting question was answered Yes', () => {
    expect(allowedExperienceFor([q([]), q([P, E])])).toEqual([P, E]);
  });

  it('is the intersection of several lists', () => {
    expect(allowedExperienceFor([q([S, P, E]), q([P, E]), q([E])])).toEqual([E]);
  });

  it('is [] (nobody qualifies) when the lists do not overlap', () => {
    expect(allowedExperienceFor([q([S]), q([P, E])])).toEqual([]);
  });
});

describe('tier labels', () => {
  it('keeps the keys in step with the experience setting, in order', () => {
    expect(EXPERIENCE_TIER_KEYS).toEqual(DEFAULT_EXPERIENCE.options.map((o) => o.key));
  });

  it('writes labels in tier order and reads them back case-insensitively', () => {
    expect(tiersToLabels([E, P])).toBe('Premium, Elite');
    expect(tiersToLabels([])).toBe('');
    expect(labelsToTiers(' premium, ELITE ')).toEqual({ keys: [P, E] });
    expect(labelsToTiers('')).toEqual({ keys: [] });
    expect(labelsToTiers('Premium, Gold')).toEqual({ unknown: 'Gold' });
  });
});
