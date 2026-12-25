import { decorateProfile } from './instructor-view';
import { policyForProfile } from './onboarding-policy';
import { withSignatureView } from './rules/rules-signature.gate';
import type { RulesSignatureService } from './rules/rules-signature.service';
import type { SettingsService } from '../settings/settings.service';

/**
 * The caller's own profile as the app reads it: `decorateProfile` plus the
 * rules signature. A function, not a provider, shared by `InstructorService`
 * and `InstructorProfileService` so both answer with the same shape.
 */
export async function ownProfileView(
  settings: SettingsService,
  signatures: RulesSignatureService,
  profile: Parameters<typeof decorateProfile>[1] & { id: string },
  documents: Parameters<typeof decorateProfile>[2],
  extras?: Parameters<typeof decorateProfile>[3],
) {
  const view = decorateProfile(
    policyForProfile(settings, profile),
    profile,
    documents,
    extras,
  );
  return withSignatureView(view, await signatures.settled(profile));
}
