import { onboardingPolicyFor } from './experience-options';
import type { OnboardingPolicy } from '../settings/settings.defaults';

/** Just enough of `SettingsService` to read the two policy groups. */
export interface PolicyReader {
  get(key: 'onboarding'): OnboardingPolicy;
  get(
    key: 'experience',
  ): import('../settings/experience.defaults').ExperiencePolicy;
}

/**
 * The onboarding policy **as it applies to one trainer** — the base policy
 * widened by the certificates their picked experience option makes mandatory
 * (client, 02-12-2026).
 *
 * One line at each of the eight places that used to read
 * `settings.get('onboarding')` and hand it to a gate. A function rather than
 * an injectable: every one of those services already has `SettingsService`, so
 * a new constructor dependency would buy nothing.
 *
 * **Anything that asks a question about a particular trainer's documents must
 * go through here** — `missingDocuments`, `unverifiedDocuments`,
 * `deriveKycStatus`, `canSubmitForReview`, `canApprove`. Reading the base
 * policy directly is correct only for the limits that have nothing to do with
 * the trainer: file size, mime types, signed-URL lifetime.
 */
export function policyForProfile(
  settings: PolicyReader,
  profile: { experienceOption?: string | null } | null | undefined,
): OnboardingPolicy {
  return onboardingPolicyFor(
    settings.get('onboarding'),
    settings.get('experience'),
    profile?.experienceOption,
  );
}
