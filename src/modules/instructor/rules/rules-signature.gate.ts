import type { OnboardingStage } from '../../../generated/prisma/enums';
import type { Gate } from '../onboarding';

export const SIGN_RULES_REASON = 'Sign the Rules & Regulations';

/**
 * Only an application still being filled in owes a signature. Submitted,
 * approved and rejected ones are never asked, so a trainer from before
 * 24-12-2026 is untouched, and one sent back to `APPLIED` signs on the way in.
 */
export const owesSignature = (stage: OnboardingStage): boolean =>
  stage === 'APPLIED';

/**
 * Adds the signature to the submit gate. Kept out of `canSubmitForReview`
 * because `canApprove` is built on that one, and approval of a trainer who
 * submitted earlier must not start asking for a signature.
 */
export function withSignature(gate: Gate, signed: boolean): Gate {
  if (signed) return gate;
  return { ok: false, reasons: [...gate.reasons, SIGN_RULES_REASON] };
}

/** The same answer on the profile's `onboarding` block the app reads. */
export function withSignatureView<
  T extends { onboarding: { canSubmit: boolean; blockedBy: string[] } },
>(view: T, signed: boolean): T {
  const { canSubmit, blockedBy } = view.onboarding;
  const gate = withSignature({ ok: canSubmit, reasons: blockedBy }, signed);
  return {
    ...view,
    onboarding: {
      ...view.onboarding,
      canSubmit: gate.ok,
      blockedBy: gate.reasons,
    },
  };
}
