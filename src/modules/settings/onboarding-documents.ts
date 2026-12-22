import type { HelloFitSettings } from './settings.defaults';

type Onboarding = HelloFitSettings['onboarding'];

/**
 * An optional document is never also required, to upload or to verify (client,
 * 10-12-2026 and 22-12-2026 — police verification optional). An
 * `app_settings.onboarding` row saved before that day still lists it in both
 * `requiredDocuments` and `verificationRequired`, and the shallow merge keeps
 * the row's lists whole, so the optional list is subtracted after the merge.
 * Missing the second list left Approve blocked on "Awaiting verification".
 */
export function withOptionalDocuments(onboarding: Onboarding): Onboarding {
  const optional = new Set(onboarding.optionalDocuments ?? []);
  if (optional.size === 0) return onboarding;

  const withoutOptional = (types: string[]) =>
    types.filter((type) => !optional.has(type));

  return {
    ...onboarding,
    requiredDocuments: withoutOptional(onboarding.requiredDocuments),
    verificationRequired: withoutOptional(onboarding.verificationRequired),
  };
}
