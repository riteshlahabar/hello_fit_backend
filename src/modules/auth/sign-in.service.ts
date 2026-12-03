import { ForbiddenException, Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { ErrorCode } from '../../common/errors/error-codes';
import { TokenService } from './token.service';
import { AccountProvisioningService } from './account-provisioning';
import { AuthIntentService, fullName } from './auth-intent';
import { DeviceService } from '../device/device.service';
import { UserStatus, type UserRole } from '../../generated/prisma/enums';
import { isRegistered } from '../instructor/registration';
import type { AppSession } from './app-session';
import type { DeviceInfoDto, RegistrationDto } from './dto/auth.dto';

/** Everything a sign-in needs once the mobile number is proven to be theirs. */
export interface ProvenMobile {
  mobile: string;
  role?: UserRole;
  intent?: 'LOGIN' | 'REGISTER';
  registration?: RegistrationDto;
  device?: DeviceInfoDto;
}

/**
 * Turns a **proven** mobile number into a session: resolve or create the
 * account, register the handset, issue the pair, describe the user.
 *
 * It knows nothing about *how* the number was proven. That is the point —
 * there are two doors now. `auth/otp/verify` proves it with a code this
 * backend issued; `auth/firebase/verify` proves it with an ID token Firebase
 * issued (client, 03-12-2026). Both land here, so the two can never drift on
 * what a suspended account does, which profile a first login creates, or what
 * the app is told afterwards.
 *
 * Proving the number is the caller's job and is **not** re-checked here.
 */
@Injectable()
export class SignInService {
  private readonly logger = new Logger(SignInService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly tokens: TokenService,
    private readonly accounts: AccountProvisioningService,
    private readonly intents: AuthIntentService,
    private readonly devices: DeviceService,
  ) {}

  async signIn(proven: ProvenMobile, via: string, requestIp?: string) {
    const existing = await this.resolveAccount(proven);

    // Which app is calling decides which profile exists after this. Omitted
    // means CUSTOMER, so the customer app, the website and older trainer
    // builds all behave as before.
    const role: UserRole = proven.role ?? 'CUSTOMER';

    // Only a REGISTER carries a name and an email; a LOGIN has nothing to
    // write, and the single-door path never had either.
    const registration = proven.registration
      ? {
          name: fullName(proven.registration),
          email: proven.registration.email,
        }
      : undefined;

    const user = existing
      ? await this.accounts.ensureProfileFor(existing, role, registration)
      : await this.accounts.createAccount(proven.mobile, role, registration);

    if (proven.device) {
      await this.devices.register(user.id, proven.device);
    }

    await this.prisma.user.update({
      where: { id: user.id },
      data: { lastLoginAt: new Date() },
    });

    const pair = await this.tokens.issuePair(
      {
        sub: user.id,
        aud: 'app',
        roles: user.roles,
        deviceId: proven.device?.deviceId,
      },
      proven.device?.deviceId,
    );

    this.logger.log(
      `App login via ${via} ${existing ? 'returning' : 'new'} user=${user.id} ip=${requestIp ?? 'unknown'}`,
    );

    return { ...pair, user: describe(user, !existing) } satisfies AppSession;
  }

  /**
   * Re-checked at sign-in, never trusted from the earlier step: `otp/send` and
   * `otp/verify` are separate requests, and the account could have been
   * created in between by the other app or by this one in another tab.
   */
  private async resolveAccount(proven: ProvenMobile) {
    const existing = await this.intents.resolveAccount({
      mobile: proven.mobile,
      role: proven.role,
      intent: proven.intent,
    });

    if (existing && existing.status !== UserStatus.ACTIVE) {
      throw new ForbiddenException({
        code: ErrorCode.ACCOUNT_SUSPENDED,
        message:
          existing.suspendReason ??
          'This account is not active. Please contact support.',
      });
    }

    return existing;
  }
}

/** What the app needs to decide which shell to load (spec 6.1). */
function describe(
  user: Awaited<ReturnType<AccountProvisioningService['createAccount']>>,
  isNewAccount: boolean,
): AppSession['user'] {
  return {
    id: user.id,
    mobile: user.mobile,
    roles: user.roles,
    language: user.language,
    isNewAccount,
    hasCustomerProfile: Boolean(user.customerProfile),
    hasInstructorProfile: Boolean(user.instructorProfile),
    instructorOnboardingStage: user.instructorProfile?.onboardingStage ?? null,
    instructorRegistered: isRegistered(user.instructorProfile ?? {}),
  };
}
