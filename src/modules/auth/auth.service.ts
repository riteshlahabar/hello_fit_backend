import {
  ForbiddenException,
  Injectable,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { ErrorCode } from '../../common/errors/error-codes';
import { maskMobile } from '../../common/privacy/mask';
import type {
  AccessTokenPayload,
  Audience,
} from '../../common/auth/auth.types';
import { OtpService } from './otp.service';
import { TokenService, type TokenPair } from './token.service';
import type {
  AdminLoginDto,
  CheckMobileDto,
  SendOtpDto,
  VerifyOtpDto,
} from './dto/auth.dto';
import { UserStatus, type UserRole } from '../../generated/prisma/enums';
import { AccountProvisioningService } from './account-provisioning';
import {
  AuthIntentService,
  assertRegistrationDetails,
  fullName,
} from './auth-intent';
import { throwOtpFailure } from './otp-errors';
import { SignInService } from './sign-in.service';
import { AdminLoginService } from './admin-login.service';
import type { AppSession } from './app-session';
import { DeviceService } from '../device/device.service';
import { OtpTestNumbers, type OtpChannel } from './otp-test-numbers';


@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly otp: OtpService,
    private readonly tokens: TokenService,
    private readonly accounts: AccountProvisioningService,
    private readonly intents: AuthIntentService,
    private readonly signIn: SignInService,
    private readonly admins: AdminLoginService,
    private readonly testNumbers: OtpTestNumbers,
  ) {}

  /**
   * Sends a login OTP. With no `intent` it deliberately does not reveal
   * whether the number is registered — the same response either way, so the
   * endpoint cannot be used to enumerate customers.
   *
   * A caller that *does* send an intent is asking to be refused early: the
   * trainer app's Login and Register screens want "Not registered yet" on the
   * screen the person is looking at, not after they have typed a code, and
   * there is no point spending an SMS on a request that cannot succeed. That
   * trades a little of the enumeration property for it, bounded by the 5/min
   * per-IP throttle on the route. -> `auth-intent.ts`
   */
  async sendLoginOtp(
    dto: SendOtpDto,
    requestIp?: string,
  ): Promise<{ sent: boolean; expiresAt: Date | null; devCode?: string }> {
    await this.intents.resolveAccount({
      mobile: dto.mobile,
      role: dto.role,
      intent: dto.intent,
    });

    const issued = await this.otp.issue(dto.mobile, 'LOGIN', requestIp);

    if (!issued) {
      throw new ForbiddenException({
        code: ErrorCode.RATE_LIMITED,
        message: 'Too many OTP requests. Please try again later.',
      });
    }

    // TODO(notification module): dispatch via MSG91/Twilio. The code is never
    // logged, in any environment: development reads `devCode` below.
    this.logger.debug(`OTP issued for ${maskMobile(dto.mobile)}`);

    return {
      sent: true,
      expiresAt: issued.expiresAt,
      ...(process.env.NODE_ENV === 'development'
        ? { devCode: issued.code }
        : {}),
    };
  }

  /**
   * Verifies the OTP and signs the person in, creating the account on first
   * login. Which profile that account gets follows `dto.role` — the trainer
   * app sends INSTRUCTOR, everything else defaults to CUSTOMER
   * (`account-provisioning.ts`).
   */
  async verifyLoginOtp(
    dto: VerifyOtpDto,
    requestIp?: string,
  ): Promise<AppSession> {
    assertRegistrationDetails(dto.intent, dto.role, dto.registration);

    const result = await this.otp.verify(dto.mobile, 'LOGIN', dto.code);

    if (!result.ok) throwOtpFailure(result.reason);

    return this.signIn.signIn(
      {
        mobile: dto.mobile,
        role: dto.role,
        intent: dto.intent,
        registration: dto.registration,
        device: dto.device,
      },
      'otp',
      requestIp,
    );
  }

  /**
   * Answers whether this number may use this door, without issuing anything.
   *
   * Exists because Firebase sends the SMS now: the apps can no longer learn
   * "not registered yet" from `otp/send`, and finding out *after* the person
   * has typed a code is the behaviour the two-door rule was added to avoid.
   *
   * Throws exactly what `otp/send` throws — same `resolveAccount`, so the
   * two can never disagree about what counts as registered.
   *
   * `otpChannel` is `server` only for an `OTP_TEST_NUMBERS` number outside
   * production: the app then skips Firebase and uses `otp/send` + `otp/verify`.
   */
  async checkMobile(
    dto: CheckMobileDto,
  ): Promise<{ ok: true; otpChannel: OtpChannel }> {
    await this.intents.resolveAccount({
      mobile: dto.mobile,
      role: dto.role,
      intent: dto.intent,
    });

    return { ok: true, otpChannel: this.testNumbers.channelFor(dto.mobile) };
  }

  /** Admin panel login. Delegated; see `admin-login.service.ts`. */
  adminLogin(dto: AdminLoginDto): Promise<TokenPair> {
    return this.admins.login(dto);
  }

  /** Rotates the refresh pair, rebuilding claims so revoked access is dropped. */
  refresh(refreshToken: string): Promise<TokenPair> {
    return this.tokens.rotate(refreshToken, (subjectId, audience) =>
      this.buildPayload(subjectId, audience),
    );
  }

  async logout(refreshToken: string, deviceId?: string): Promise<void> {
    await this.tokens.revoke(refreshToken);

    if (deviceId) {
      await this.prisma.device.updateMany({
        where: { deviceId, revokedAt: null },
        data: { revokedAt: new Date(), fcmToken: null },
      });
    }
  }

  /**
   * Rebuilt on every refresh rather than copied from the old token, so a role
   * or permission change takes effect within one access-token lifetime.
   */
  private async buildPayload(
    subjectId: string,
    audience: Audience,
  ): Promise<AccessTokenPayload> {
    if (audience === 'admin') return this.admins.payloadFor(subjectId);

    const user = await this.prisma.user.findFirst({
      where: { id: subjectId, deletedAt: null },
    });

    if (!user || user.status !== UserStatus.ACTIVE) {
      throw new UnauthorizedException({
        code: ErrorCode.UNAUTHENTICATED,
        message: 'Account is no longer active',
      });
    }

    return { sub: user.id, aud: 'app', roles: user.roles };
  }
}
