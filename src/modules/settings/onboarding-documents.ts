import type { HelloFitSettings } from './settings.defaults';

type Onboarding = HelloFitSettings['onboarding'];

/**
 * An optional document is never also required (client, 10-12-2026 — police
 * verification optional). An `app_settings.onboarding` row saved before that
 * day still lists it in `requiredDocuments`, and the shallow merge keeps the
 * row's list whole, so the optional list is subtracted after the merge.
 */
export function withOptionalDocuments(onboarding: Onboarding): Onboarding {
  const optional = new Set(onboarding.optionalDocuments ?? []);
  if (optional.size === 0) return onboarding;

  return {
    ...onboarding,
    requiredDocuments: onboarding.requiredDocuments.filter(
      (type) => !optional.has(type),
    ),
  };
}
