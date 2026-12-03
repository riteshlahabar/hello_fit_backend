import type { UserRole } from '../../generated/prisma/enums';
import type { TokenPair } from './token.service';

/**
 * What the app needs to decide which shell to load (spec 6.1).
 *
 * Its own file because both sign-in doors return it — `auth/otp/verify` and
 * `auth/firebase/verify` — and `AuthService` importing it from
 * `SignInService` while `SignInService` imports nothing back is the shape
 * that keeps those two from forming a cycle.
 */
export interface AppSession extends TokenPair {
  user: {
    id: string;
    mobile: string;
    roles: UserRole[];
    language: string;
    isNewAccount: boolean;
    hasCustomerProfile: boolean;
    hasInstructorProfile: boolean;
    /** Null unless the person has applied to teach. */
    instructorOnboardingStage: string | null;
    /**
     * Whether the trainer finished registration — the wizard through document
     * upload, not the OTP (client, 02-12-2026). False on a brand-new number
     * and on anyone mid-wizard, so the app knows to resume the wizard rather
     * than open the shell. -> `instructor/registration.ts`
     */
    instructorRegistered: boolean;
  };
}
