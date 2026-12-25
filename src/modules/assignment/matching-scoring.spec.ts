import { eligible } from '../../../test/matching-candidate-fixture';
import { DEFAULT_SETTINGS } from '../settings/settings.defaults';
import { scoreCandidate, type Candidate } from './matching.calculator';

const policy = DEFAULT_SETTINGS.assignment;

describe('scoreCandidate', () => {
  const context = { maxSessionsToday: 4 };

  it('never exceeds the total of the configured weights', () => {
    const perfect: Candidate = {
      ...eligible,
      ratingAvg: 5,
      reliabilityScore: 100,
      distanceKm: 0,
      sessionsToday: 0,
      pastSessionsWithCustomer: 10,
    };

    const total = Object.values(policy.weights).reduce((a, b) => a + b, 0);

    expect(scoreCandidate(perfect, context, policy).score).toBeLessThanOrEqual(
      total,
    );
  });

  it('scores a closer teacher above an identical distant one', () => {
    const near = scoreCandidate({ ...eligible, distanceKm: 1 }, context, policy);
    const far = scoreCandidate({ ...eligible, distanceKm: 20 }, context, policy);

    expect(near.score).toBeGreaterThan(far.score);
  });

  it('scores a higher-rated teacher above a lower-rated one', () => {
    const good = scoreCandidate({ ...eligible, ratingAvg: 5 }, context, policy);
    const poor = scoreCandidate({ ...eligible, ratingAvg: 2 }, context, policy);

    expect(good.score).toBeGreaterThan(poor.score);
  });

  it('gives a brand-new teacher a neutral rating rather than zero', () => {
    const fresh = scoreCandidate(
      { ...eligible, ratingCount: 0, ratingAvg: 0 },
      context,
      policy,
    );

    expect(fresh.components.rating).toBeGreaterThan(0);
  });

  it('rewards continuity with the same customer', () => {
    const known = scoreCandidate(
      { ...eligible, pastSessionsWithCustomer: 5 },
      context,
      policy,
    );
    const unknown = scoreCandidate(eligible, context, policy);

    expect(known.score).toBeGreaterThan(unknown.score);
  });

  it('prefers the less loaded teacher', () => {
    const light = scoreCandidate({ ...eligible, sessionsToday: 0 }, context, policy);
    const heavy = scoreCandidate({ ...eligible, sessionsToday: 3 }, context, policy);

    expect(light.score).toBeGreaterThan(heavy.score);
  });

  it('penalises a missed language preference', () => {
    const matched = scoreCandidate(
      eligible,
      { ...context, preferredLanguage: 'hi' },
      policy,
    );
    const missed = scoreCandidate(
      eligible,
      { ...context, preferredLanguage: 'ta' },
      policy,
    );

    expect(matched.score).toBeGreaterThan(missed.score);
  });

  it('does not penalise when the customer stated no preference', () => {
    const noPreference = scoreCandidate(eligible, context, policy);

    expect(noPreference.components.preferenceMatch).toBe(
      policy.weights.preferenceMatch,
    );
  });
});
