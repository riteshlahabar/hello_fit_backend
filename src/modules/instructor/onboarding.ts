/**
 * The teacher onboarding pipeline (spec 3.6), as pure functions.
 *
 * No DB and no HTTP, because this is the part ops will argue about: "why can't
 * this applicant be approved?" has to be answerable from the profile and the
 * document list alone, and reproducibly. Every decision here reads the policy
 * passed in — which documents are required, which must be verified, whether a
 * demo is part of the pipeline — because section 12 of the spec leaves the
 * empanelled-vs-salaried question open and that changes the required set.
 *
 * This file is the one door to it. The rules are in `onboarding-document.rules.ts`,
 * `onboarding-gates.ts` and `onboarding-stages.ts`.
 */
export {
  deriveKycStatus,
  expiredDocuments,
  missingDocuments,
  unverifiedDocuments,
  type DocumentLike,
} from './onboarding-document.rules';
export {
  canApprove,
  canSubmitForReview,
  isEligibleForWork,
  missingProfileFields,
  type ApplicantLike,
  type Gate,
} from './onboarding-gates';
export {
  STAGE_SEQUENCE,
  allowedTransitions,
  canTransition,
  stageProgressPercent,
} from './onboarding-stages';
