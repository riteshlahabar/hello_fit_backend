import {
  experienceCertificates,
  experienceOptionKeys,
  findExperienceOption,
  onboardingPolicyFor,
  suggestedCommissionPct,
} from './experience-options';
import { DEFAULT_EXPERIENCE } from '../settings/experience.defaults';
import { DEFAULT_SETTINGS } from '../settings/settings.defaults';

const experience = DEFAULT_EXPERIENCE;
const onboarding = DEFAULT_SETTINGS.onboarding;

describe('the client list, 02-12-2026', () => {
  it('is four options', () => {
    expect(experienceOptionKeys(experience)).toEqual([
      'PT_UPTO_2Y',
      'PT_2Y_PLUS',
      'PT_SP_1Y_PLUS',
      'PT_SP_3Y_PLUS',
    ]);
  });

  // The client's four sentences, as percentages. Trainer share is the number
  // they wrote; the platform cut is what the column holds.
  it.each([
    ['PT_UPTO_2Y', 55, 45],
    ['PT_2Y_PLUS', 60, 40],
    ['PT_SP_1Y_PLUS', 65, 35],
    ['PT_SP_3Y_PLUS', 70, 30],
  ])('%s pays the trainer %i%% and keeps %i%%', (key, share, cut) => {
    const option = findExperienceOption(experience, key);
    expect(option?.trainerSharePct).toBe(share);
    expect(option?.commissionPct).toBe(cut);
    expect(suggestedCommissionPct(experience, key)).toBe(cut);
  });

  // Personal Trainer alone never passes 60%; Special Population is the jump.
  it('asks for Special Population only on the two higher options', () => {
    expect(experienceCertificates(experience, 'PT_UPTO_2Y')).toEqual([
      'PERSONAL_TRAINER_CERT',
    ]);
    expect(experienceCertificates(experience, 'PT_2Y_PLUS')).toEqual([
      'PERSONAL_TRAINER_CERT',
    ]);
    expect(experienceCertificates(experience, 'PT_SP_3Y_PLUS')).toEqual([
      'PERSONAL_TRAINER_CERT',
      'SPECIAL_POPULATION_CERT',
    ]);
  });
});

describe('onboardingPolicyFor', () => {
  it('adds the option certificates to both document lists', () => {
    const widened = onboardingPolicyFor(
      onboarding,
      experience,
      'PT_SP_1Y_PLUS',
    );

    for (const list of [
      widened.requiredDocuments,
      widened.verificationRequired,
    ]) {
      expect(list).toContain('PERSONAL_TRAINER_CERT');
      expect(list).toContain('SPECIAL_POPULATION_CERT');
    }
    // The base list is untouched — every other document is still demanded.
    expect(widened.requiredDocuments).toContain('PAN');
  });

  it('adds nothing for a trainer who has not picked', () => {
    expect(onboardingPolicyFor(onboarding, experience, null)).toBe(onboarding);
  });

  // A key the client has since edited out of the setting. Widening nothing is
  // the safe answer; the stale pick is an ops problem, not a 500.
  it('ignores a stale key', () => {
    expect(onboardingPolicyFor(onboarding, experience, 'GONE')).toBe(
      onboarding,
    );
    expect(suggestedCommissionPct(experience, 'GONE')).toBeNull();
  });

  it('does not duplicate a type the base list already demands', () => {
    const policy = {
      ...onboarding,
      requiredDocuments: [
        ...onboarding.requiredDocuments,
        'PERSONAL_TRAINER_CERT',
      ],
    };
    const widened = onboardingPolicyFor(policy, experience, 'PT_UPTO_2Y');
    const hits = widened.requiredDocuments.filter(
      (t) => t === 'PERSONAL_TRAINER_CERT',
    );
    expect(hits).toHaveLength(1);
  });
});
