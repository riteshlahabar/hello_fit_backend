import {
  canSubmitForReview,
  expiredDocuments,
  missingDocuments,
  missingProfileFields,
  stageProgressPercent,
  unverifiedDocuments,
  type DocumentLike,
} from './onboarding';
import {
  formatDateOrNull,
  formatDateTimeOrNull,
} from '../../common/dates/format';
import { profileCompletion } from './profile-completion';
import { resolveAddresses, type AddressColumns } from './profile-address';
import { PHOTO_MIME_TYPES } from './profile-photo';
import type { OnboardingStage } from '../../generated/prisma/enums';
import type { OnboardingPolicy } from '../settings/settings.defaults';
import { fileKindFor } from './instructor-files';
import { registrationView, type RegistrationColumns } from './registration';

/**
 * What an instructor profile and its documents look like on the wire.
 *
 * Pure functions on purpose: the trainer app and the admin panel both render
 * these shapes, and the two surfaces cannot be allowed to disagree about what
 * is missing or how a date reads. Takes the resolved policy rather than
 * `SettingsService`, so it needs no injection and is directly testable.
 *
 * Hard rule 4: every date out of here is `dd-mm-yyyy`, a timestamp
 * `dd-mm-yyyy HH:mm:ss`. The columns stay real `date` / `timestamptz` — only
 * the way out changes. → `state/date-format.md`
 */

/** The profile columns the onboarding view reads. */
export interface ProfileForView extends AddressColumns, RegistrationColumns {
  name: string;
  bio?: string | null;
  experienceYears: number;
  /** The page-16 experience option key — widens this trainer's document list. */
  experienceOption?: string | null;
  languages: string[];
  specialisations: string[];
  homeBaseLat?: unknown;
  homeBaseLng?: unknown;
  codeOfConductAt?: Date | null;
  dob?: Date | null;
  joinedAt?: Date | null;
  createdAt?: Date;
  updatedAt?: Date;
  onboardingStage: OnboardingStage;
  /** Read only by `profileCompletion` — page 24's ring, 02-12-2026. */
  photoUrl?: string | null;
  qualification?: string | null;
  emergencyContactName?: string | null;
  emergencyContactRelation?: string | null;
  emergencyContactMobile?: string | null;
}

/** A document row as it comes back from Prisma. */
export interface DocumentForView extends DocumentLike {
  id?: string;
  fileUrl?: string;
  issueDate?: Date | null;
  verifiedAt?: Date | null;
  createdAt?: Date;
  updatedAt?: Date;
}

/**
 * The onboarding view both the app and the admin panel render: where the
 * applicant is, what is still missing, and what is blocking approval.
 * Assembled from the pure calculator so the two surfaces cannot diverge.
 */
export function decorateProfile<T extends ProfileForView>(
  policy: OnboardingPolicy,
  profile: T,
  documents: DocumentLike[],
  /**
   * The two facts no profile row carries. Supplied by the surfaces that have
   * them to hand; **omitted means "do not report completion"**, not "zero" —
   * a ring that read 75% on the admin panel because nobody asked about the
   * bank account would be worse than no ring.
   */
  extras?: { hasBankAccount: boolean; hasAvailabilityRange: boolean },
) {
  const submission = canSubmitForReview(policy, profile, documents);
  const missing = missingDocuments(policy, documents);

  return {
    ...profile,
    // The permanent / current pair, resolved once here rather than in each
    // surface (client, 01-12-2026). The raw columns are still spread above,
    // so nothing that reads `city` today breaks.
    ...resolveAddresses(profile),
    ...profileDates(profile),
    onboarding: {
      stage: profile.onboardingStage,
      // Whether registration itself finished, which is not the same question
      // as how far approval has got (client, 02-12-2026) -> `registration.ts`.
      ...registrationView(profile),
      progressPercent: stageProgressPercent(policy, profile.onboardingStage),
      requiredDocuments: policy.requiredDocuments,
      missingDocuments: missing,
      unverifiedDocuments: unverifiedDocuments(policy, documents),
      expiredDocuments: expiredDocuments(documents).map((d) =>
        String(d.docType),
      ),
      missingProfileFields: missingProfileFields(profile),
      codeOfConductAccepted: Boolean(profile.codeOfConductAt),
      canSubmit: submission.ok,
      blockedBy: submission.reasons,
      ...uploadRules(policy),
      // Page 24's ring (client, 02-12-2026). Field-wise, unlike
      // `progressPercent` above, which measures the approval pipeline.
      ...(extras
        ? {
            profileCompletion: profileCompletion({
              ...profile,
              missingDocuments: missing,
              hasBankAccount: extras.hasBankAccount,
              hasAvailabilityRange: extras.hasAvailabilityRange,
            }),
          }
        : {}),
    },
  };
}

/**
 * What the upload screens are allowed to accept, straight off the policy.
 *
 * Page 12's sample-photo sheet prints the size cap and the accepted types
 * (client, 01-12-2026) and page 16 needs to know which rows take more than
 * one file. Both would otherwise hard-code numbers the server could refuse —
 * `settings.defaults.ts` is the only place a limit is written down.
 */
function uploadRules(policy: OnboardingPolicy) {
  return {
    photo: {
      maxFileSizeMb: policy.maxFileSizeMb,
      allowedMimeTypes: PHOTO_MIME_TYPES,
    },
    multiUploadDocuments: policy.multiUploadDocuments,
    maxDocumentsPerType: policy.maxDocumentsPerType,
  };
}

/**
 * The date columns of a profile, formatted. `dob` is the calendar day; the rest
 * are instants, so they carry the clock.
 */
export function profileDates(profile: ProfileForView) {
  return {
    dob: formatDateOrNull(profile.dob),
    ...('joinedAt' in profile && {
      joinedAt: formatDateOrNull(profile.joinedAt),
    }),
    ...('codeOfConductAt' in profile && {
      codeOfConductAt: formatDateTimeOrNull(profile.codeOfConductAt),
    }),
    ...(profile.createdAt && {
      createdAt: formatDateTimeOrNull(profile.createdAt),
    }),
    ...(profile.updatedAt && {
      updatedAt: formatDateTimeOrNull(profile.updatedAt),
    }),
  };
}

/**
 * A document row for a response: dates formatted and `fileUrl` gone.
 *
 * `fileUrl` is an object key in the private bucket and must never leave the
 * server — the caller gets a short-lived signed URL from a separate route. The
 * strip is here, in one place, rather than repeated at each of the five call
 * sites that return a document.
 */
export function documentView<T extends DocumentForView>(document: T) {
  const { fileUrl: _fileUrl, ...rest } = document;

  return {
    ...rest,
    // Image or PDF, from the key's extension — the admin review page shows a
    // thumbnail for one and a file tile for the other, and the key itself
    // never leaves the server.
    fileKind: fileKindFor(document.fileUrl),
    issueDate: formatDateOrNull(document.issueDate),
    expiryDate: formatDateOrNull(document.expiryDate),
    ...('verifiedAt' in document && {
      verifiedAt: formatDateTimeOrNull(document.verifiedAt),
    }),
    ...(document.createdAt && {
      createdAt: formatDateTimeOrNull(document.createdAt),
    }),
    ...(document.updatedAt && {
      updatedAt: formatDateTimeOrNull(document.updatedAt),
    }),
  };
}
