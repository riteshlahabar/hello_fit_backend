import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { ErrorCode } from '../../common/errors/error-codes';
import { APP_USER_INCLUDE } from './account-provisioning';
import type { AuthIntent, RegistrationDto } from './dto/auth.dto';
import type { UserRole } from '../../generated/prisma/enums';

/**
 * The two-door rule: Login refuses an unknown number, Register refuses a known
 * one.
 *
 * Client, 03-12-2026: the trainer app shows a Login screen (page 06) and a
 * Register screen (page 09) with a link each way. Until now both were the same
 * call — `otp/verify` created the account whenever the mobile was new
 * (`account-provisioning.ts`, 27-11-2026) — so neither screen could tell the
 * person they had used the wrong one.
 *
 * **"Has an account" means the profile for the calling app exists**, not
 * `registeredAt` from `instructor/registration.ts`. That column means the
 * wizard finished through document upload, which is a later gate: a trainer
 * stopped halfway has an account and must be able to log back in and resume
 * (`wizard_resume.dart`). Gating Login on `registeredAt` would tell them to
 * register, and Register would then tell them they already had — a deadlock
 * with no way into the app.
 *
 * A consequence worth naming: someone who is only a HelloFit *customer* has no
 * instructor profile, so the trainer app sends them to Register. That is the
 * intent — registering there adds the INSTRUCTOR role and profile to the same
 * `users` row (`ensureProfileFor`), never a second account, and page 09 is
 * what collects the name and email an instructor stub lacks.
 */

/** Just the two profile pointers the rule reads. */
export interface AccountProfiles {
  customerProfile: { id: string } | null;
  instructorProfile: { id: string } | null;
}

export interface IntentCheck {
  intent?: AuthIntent;
  role?: UserRole;
  existing: AccountProfiles | null;
}

/** Whether the account already exists *for the app that is calling*. */
export function hasAccountFor(
  existing: AccountProfiles | null,
  role: UserRole,
): boolean {
  if (!existing) return false;
  return role === 'INSTRUCTOR'
    ? Boolean(existing.instructorProfile)
    : Boolean(existing.customerProfile);
}

/**
 * Refuses when the screen and the account disagree. A caller that sends no
 * `intent` is left alone, so the customer app, the website and older trainer
 * builds keep the single-door behaviour they were written against.
 */
export function assertIntentAllows({
  intent,
  role,
  existing,
}: IntentCheck): void {
  if (!intent) return;

  const forRole: UserRole = role ?? 'CUSTOMER';
  const registered = hasAccountFor(existing, forRole);

  if (intent === 'LOGIN' && !registered) {
    throw new NotFoundException({
      code: ErrorCode.ACCOUNT_NOT_REGISTERED,
      message: 'Not registered yet. Please register to continue.',
    });
  }

  if (intent === 'REGISTER' && registered) {
    throw new ConflictException({
      code: ErrorCode.ACCOUNT_ALREADY_REGISTERED,
      message: 'Already registered. Please login.',
    });
  }
}

/**
 * The name and email page 09 collects. Checked here rather than with a
 * decorator because class-validator cannot say "required only when `intent` is
 * REGISTER" without a custom constraint, and the rule belongs beside the
 * intent it depends on.
 *
 * Only the trainer app is held to it: a CUSTOMER register (the website, later)
 * asks for nothing beyond the mobile number today.
 */
export function assertRegistrationDetails(
  intent: AuthIntent | undefined,
  role: UserRole | undefined,
  registration?: RegistrationDto,
): void {
  if (intent !== 'REGISTER' || role !== 'INSTRUCTOR') return;

  if (!registration) {
    throw new BadRequestException({
      code: ErrorCode.VALIDATION_FAILED,
      message: 'registration is required to create a trainer account',
    });
  }
}

/** `instructor_profiles.name` is one column, so page 09's two fields join. */
export function fullName(registration: RegistrationDto): string {
  return `${registration.firstName} ${registration.lastName}`.trim();
}

@Injectable()
export class AuthIntentService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Looks the mobile up and applies the rule in one step, so `otp/send` and
   * `otp/verify` cannot drift apart on what counts as registered.
   *
   * Return type is inferred on purpose: callers need the whole user row
   * (status, suspendReason, roles) and naming a narrower interface here would
   * mean restating the Prisma payload in two places.
   */
  async resolveAccount(input: {
    mobile: string;
    role?: UserRole;
    intent?: AuthIntent;
  }) {
    const existing = await this.prisma.user.findUnique({
      where: { mobile: input.mobile },
      include: APP_USER_INCLUDE,
    });

    assertIntentAllows({
      intent: input.intent,
      role: input.role,
      existing,
    });

    return existing;
  }
}
