import { documentLabels } from './document-labels';
import {
  expiredDocuments,
  gatingExpired,
  missingDocuments,
  unverifiedDocuments,
  type DocumentLike,
} from './onboarding-document.rules';
import type { OnboardingPolicy } from '../settings/settings.defaults';
import type { KycStatus, OnboardingStage } from '../../generated/prisma/enums';

/** The yes/no questions: may they submit, be approved, be offered work. */

/** The subset of InstructorProfile the pipeline cares about. */
export interface ApplicantLike {
  name: string;
  bio?: string | null;
  experienceYears: number;
  languages: string[];
  specialisations: string[];
  homeBaseLat?: unknown;
  homeBaseLng?: unknown;
  /**
   * The page-16 experience option, or null if the trainer has not picked one
   * (client, 02-12-2026). Required at submission: the pick is what decides
   * which certificates are mandatory, so an application without it has no
   * document list to be judged against.
   */
  experienceOption?: string | null;
  codeOfConductAt?: Date | null;
}

export interface Gate {
  ok: boolean;
  /** Human-readable, ordered, and safe to show the applicant. */
  reasons: string[];
}

// -------------------------------------------------------------------- profile

/**
 * Fields an applicant must fill before the application is reviewable.
 *
 * `languages` and `homeBase` were dropped on 19 Nov 2026 (client): neither has
 * a screen anywhere in the 74-page design pack, so the gate could never be
 * passed from the app. **`homeBaseLat/Lng` stay on the profile** — they feed
 * distance ranking in `provider-search` (§5.5, §5.6) — they are simply no
 * longer demanded at submission.
 */
export function missingProfileFields(applicant: ApplicantLike): string[] {
  const missing: string[] = [];
  if (applicant.name.trim().length === 0) missing.push('name');
  if (!applicant.bio || applicant.bio.trim().length === 0) missing.push('bio');
  if (applicant.specialisations.length === 0) missing.push('specialisations');
  if (!applicant.experienceOption) missing.push('experience');
  return missing;
}

// ---------------------------------------------------------------------- gates

/**
 * May this applicant submit for review? Profile complete, every required
 * document uploaded, and the code of conduct accepted.
 */
export function canSubmitForReview(
  policy: OnboardingPolicy,
  applicant: ApplicantLike,
  documents: DocumentLike[],
): Gate {
  const reasons: string[] = [];

  const fields = missingProfileFields(applicant);
  if (fields.length > 0) {
    reasons.push(`Complete your profile: ${fields.join(', ')}`);
  }

  const missing = missingDocuments(policy, documents);
  if (missing.length > 0) {
    reasons.push(`Upload these documents: ${documentLabels(missing)}`);
  }

  if (!applicant.codeOfConductAt) {
    reasons.push('Accept the code of conduct');
  }

  return { ok: reasons.length === 0, reasons };
}

/**
 * May this applicant be approved? Everything submission needs, plus every
 * must-verify document actually verified and unexpired. Admin cannot click
 * through this — an approved teacher is one we send into a stranger's home.
 */
export function canApprove(
  policy: OnboardingPolicy,
  applicant: ApplicantLike,
  documents: DocumentLike[],
): Gate {
  const gate = canSubmitForReview(policy, applicant, documents);
  const reasons = [...gate.reasons];

  const unverified = unverifiedDocuments(policy, documents);
  if (unverified.length > 0) {
    reasons.push(`Awaiting verification: ${documentLabels(unverified)}`);
  }

  const expired = gatingExpired(policy, documents);
  if (expired.length > 0) {
    reasons.push(
      `Expired documents: ${documentLabels(expired.map((d) => String(d.docType)))}`,
    );
  }

  return { ok: reasons.length === 0, reasons };
}

/**
 * Can this teacher be offered work? The hard filter assignment applies, kept
 * here so the two can never drift: approved, KYC verified, no expired document.
 */
export function isEligibleForWork(
  stage: OnboardingStage,
  kycStatus: KycStatus,
  documents: DocumentLike[],
  asOf: Date = new Date(),
): boolean {
  return (
    stage === 'APPROVED' &&
    kycStatus === 'VERIFIED' &&
    expiredDocuments(documents, asOf).length === 0
  );
}
