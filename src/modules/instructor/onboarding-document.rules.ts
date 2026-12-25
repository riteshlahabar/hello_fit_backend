import type { OnboardingPolicy } from '../settings/settings.defaults';
import type {
  DocumentType,
  KycStatus,
  VerifyStatus,
} from '../../generated/prisma/enums';

/** What the document list says: missing, unverified, expired, and the KYC flag. */

export interface DocumentLike {
  docType: DocumentType;
  verifyStatus: VerifyStatus;
  expiryDate?: Date | null;
}

/**
 * Required document types with nothing uploaded yet. A `REJECTED` upload counts
 * as missing — the applicant has to replace it — while `PENDING` counts as
 * present, because submitting for review is what triggers the check.
 */
export function missingDocuments(
  policy: OnboardingPolicy,
  documents: DocumentLike[],
): string[] {
  const usable = new Set(
    documents
      .filter((d) => d.verifyStatus !== 'REJECTED')
      .map((d) => String(d.docType)),
  );
  return policy.requiredDocuments.filter((type) => !usable.has(type));
}

/**
 * Required-and-must-be-verified document types not yet `VERIFIED`. This is the
 * approval gate, separate from the submission gate: a photo may be missing a
 * reviewer's tick without blocking the hire, a police verification may not.
 */
export function unverifiedDocuments(
  policy: OnboardingPolicy,
  documents: DocumentLike[],
): string[] {
  const verified = new Set(
    documents
      .filter((d) => d.verifyStatus === 'VERIFIED')
      .map((d) => String(d.docType)),
  );
  return policy.verificationRequired.filter((type) => !verified.has(type));
}

/**
 * Documents already past their expiry date. An expired police verification is
 * as good as none — this is what the expiry-reminder job acts on and what stops
 * a long-serving teacher drifting out of compliance unnoticed.
 */
export function expiredDocuments(
  documents: DocumentLike[],
  asOf: Date = new Date(),
): DocumentLike[] {
  return documents.filter(
    (d) =>
      d.expiryDate instanceof Date && d.expiryDate.getTime() < asOf.getTime(),
  );
}

/**
 * The KYC flag derived from the documents, so it can never disagree with them.
 * Stored on the profile only because assignment filters on it on every search
 * and must not join the document table to do it.
 *
 * `REJECTED` wins over `PENDING`: an applicant with one rejected document needs
 * to act, and showing "pending" would hide that.
 */
export function deriveKycStatus(
  policy: OnboardingPolicy,
  documents: DocumentLike[],
): KycStatus {
  if (documents.length === 0) return 'NOT_SUBMITTED';

  const required = new Set(policy.verificationRequired);
  const relevant = documents.filter((d) => required.has(String(d.docType)));

  if (relevant.some((d) => d.verifyStatus === 'REJECTED')) return 'REJECTED';
  if (unverifiedDocuments(policy, documents).length > 0) return 'PENDING';
  if (gatingExpired(policy, documents).length > 0) return 'PENDING';
  return 'VERIFIED';
}

/**
 * Expired documents that block KYC and approval. An optional type (police
 * verification, client 10-12-2026) never does: the admin judges it on review.
 */
export function gatingExpired(policy: OnboardingPolicy, documents: DocumentLike[]) {
  const optional = new Set(policy.optionalDocuments ?? []);
  return expiredDocuments(documents).filter(
    (d) => !optional.has(String(d.docType)),
  );
}
