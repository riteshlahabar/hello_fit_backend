import type {
  ApplicantLike,
  DocumentLike,
} from '../src/modules/instructor/onboarding';
import { DEFAULT_SETTINGS } from '../src/modules/settings/settings.defaults';
import type { OnboardingPolicy } from '../src/modules/settings/settings.defaults';
import type { DocumentType, VerifyStatus } from '../src/generated/prisma/enums';

/** Shared by the three `onboarding-*.spec.ts` files. */

export const policy: OnboardingPolicy = DEFAULT_SETTINGS.onboarding;

/**
 * The five-stage pipeline. The defaults have screening and demo off
 * (client, 20-11-2026), so the tests that exercise those optional steps opt
 * back in here rather than asserting against a policy nobody runs.
 */
export const fullPolicy: OnboardingPolicy = {
  ...policy,
  screeningCallRequired: true,
  demoSessionRequired: true,
};

export const doc = (
  docType: DocumentType,
  verifyStatus: VerifyStatus = 'VERIFIED',
  expiryDate?: Date | null,
): DocumentLike => ({ docType, verifyStatus, expiryDate });

/** Every required type, all verified. */
export const fullSet = (status: VerifyStatus = 'VERIFIED'): DocumentLike[] =>
  policy.requiredDocuments.map((t) => doc(t as DocumentType, status));

export const applicant = (over: Partial<ApplicantLike> = {}): ApplicantLike => ({
  name: 'Asha Kulkarni',
  bio: 'Hatha and prenatal yoga, 8 years.',
  experienceYears: 8,
  languages: ['en', 'mr'],
  specialisations: ['hatha', 'prenatal'],
  homeBaseLat: 18.5204,
  homeBaseLng: 73.8567,
  // The page-16 pick, mandatory at submission since 02-12-2026.
  experienceOption: 'PT_2Y_PLUS',
  codeOfConductAt: new Date('2026-11-01T10:00:00Z'),
  ...over,
});
