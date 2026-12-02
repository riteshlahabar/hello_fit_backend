import { formatDateTimeOrNull } from '../../common/dates/format';

/**
 * What "a registered trainer" means — one definition, read by every surface.
 *
 * Client, 02-12-2026: *"when trainer register then after completion of all
 * task upto document uploading then registration done, not previously."*
 * Verifying an OTP creates the account and an unnamed `instructor_profiles`
 * stub (`auth/account-provisioning.ts`, 27-11-2026); that stub used to count
 * as a trainer the moment it existed, so a person who typed a mobile number
 * and stopped appeared in the admin trainer list and in every trainer count.
 *
 * Registration now finishes where the wizard finishes: `submitForReview`,
 * whose gate (`canSubmitForReview`) cannot pass until **every required
 * document is uploaded**. That call stamps `registeredAt`, and this file is
 * the only place that reads it — a second opinion about who is registered is
 * exactly the drift to avoid.
 *
 * The partial row is deliberately kept, not deleted: the applicant resumes
 * where they left off (`wizard_resume.dart`, client 02-12-2026).
 *
 * Approval is a separate, later gate and is untouched by this —
 * `onboardingStage` / `kycStatus` still decide who may be offered work.
 */

/** Prisma `where` fragment: rows whose registration actually finished. */
export const REGISTERED_INSTRUCTOR = { registeredAt: { not: null } } as const;

export interface RegistrationColumns {
  registeredAt?: Date | null;
}

export function isRegistered(profile: RegistrationColumns): boolean {
  return profile.registeredAt instanceof Date;
}

/**
 * The registration pair every profile response carries. `registeredAt` is a
 * timestamp, so it reads `dd-mm-yyyy HH:mm:ss` (hard rule 4).
 */
export function registrationView(profile: RegistrationColumns) {
  return {
    registered: isRegistered(profile),
    registeredAt: formatDateTimeOrNull(profile.registeredAt),
  };
}
