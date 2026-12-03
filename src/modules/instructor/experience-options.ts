import type { OnboardingPolicy } from '../settings/settings.defaults';
import type {
  ExperienceOption,
  ExperiencePolicy,
} from '../settings/experience.defaults';

/**
 * What a trainer's picked experience option means for onboarding, as pure
 * functions — no DB, no HTTP, so "why is this certificate being asked for?"
 * is answerable from the option alone.
 *
 * The client's four options (02-12-2026) each name their own mandatory
 * certificates. Rather than teach the onboarding gate a second rule, this
 * module **widens the policy**: `onboardingPolicyFor` returns the same
 * `OnboardingPolicy` with the picked option's certificates added to the two
 * document lists. `missingDocuments`, `unverifiedDocuments`, `deriveKycStatus`
 * and both gates then keep working unchanged — they simply receive a policy
 * that already knows what this trainer must produce.
 */

/** The picked option, or `undefined` for a trainer who has not picked yet. */
export function findExperienceOption(
  policy: ExperiencePolicy,
  key: string | null | undefined,
): ExperienceOption | undefined {
  if (!key) return undefined;
  return policy.options.find((option) => option.key === key);
}

/** Every key the client's list currently admits — the only accepted values. */
export function experienceOptionKeys(policy: ExperiencePolicy): string[] {
  return policy.options.map((option) => option.key);
}

/**
 * The certificates this trainer must produce. Empty for a trainer with no
 * option picked: demanding a certificate nobody has asked them for would
 * block a submit with a reason they cannot act on.
 */
export function experienceCertificates(
  policy: ExperiencePolicy,
  key: string | null | undefined,
): string[] {
  return findExperienceOption(policy, key)?.certificates ?? [];
}

/**
 * The onboarding policy as it applies to **this** trainer: the option's
 * certificates appended to `requiredDocuments` (uploaded before submit) and to
 * `verificationRequired` (`VERIFIED` before approval), deduplicated so a type
 * the client later adds to the base list is not asked for twice.
 *
 * A key no longer in the option list — the client edited the setting after the
 * trainer picked — widens nothing rather than throwing: the stale pick is an
 * ops problem, not a reason to make the trainer's own profile unreadable.
 */
export function onboardingPolicyFor(
  onboarding: OnboardingPolicy,
  experience: ExperiencePolicy,
  key: string | null | undefined,
): OnboardingPolicy {
  const certificates = experienceCertificates(experience, key);
  if (certificates.length === 0) return onboarding;

  return {
    ...onboarding,
    requiredDocuments: union(onboarding.requiredDocuments, certificates),
    verificationRequired: union(onboarding.verificationRequired, certificates),
  };
}

/**
 * The commission percent this option suggests — the **platform's** cut, which
 * is what `InstructorProfile.commissionPct` holds. Null when no option is
 * picked or the pick is stale: the admin then types the figure themselves.
 *
 * A suggestion, never an assignment. The admin sets the percent at
 * verification and may enter a different one (client, 02-12-2026).
 */
export function suggestedCommissionPct(
  policy: ExperiencePolicy,
  key: string | null | undefined,
): number | null {
  return findExperienceOption(policy, key)?.commissionPct ?? null;
}

function union(base: string[], extra: string[]): string[] {
  return [...new Set([...base, ...extra])];
}
