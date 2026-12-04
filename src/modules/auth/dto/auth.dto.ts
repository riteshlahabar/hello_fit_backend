import { Transform, Type } from 'class-transformer';
import {
  IsEmail,
  IsEnum,
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  Length,
  Matches,
  MaxLength,
  ValidateNested,
} from 'class-validator';
import { DevicePlatform, UserRole } from '../../../generated/prisma/enums';
import { OTP_LENGTH } from '../otp.service';

/** Indian mobile numbers, stored and compared in E.164-ish digits only. */
const MOBILE_PATTERN = /^[6-9]\d{9}$/;

/** Names, as typed on the trainer app's registration form (page 09). */
const NAME_PATTERN = /^[A-Za-z][A-Za-z .'-]*$/;

/**
 * Which door the person came through. The trainer app has a Login screen and a
 * Register screen (client, 03-12-2026), so the same OTP pair has to be able to
 * refuse: Login must not quietly create an account, and Register must not
 * silently sign an existing trainer in.
 *
 * Omitted keeps the old single-door behaviour — the customer app, the website
 * and every trainer build already in someone's hands send nothing.
 * -> `auth/auth-intent.ts`
 */
export const AUTH_INTENTS = ['LOGIN', 'REGISTER'] as const;
export type AuthIntent = (typeof AUTH_INTENTS)[number];

export class SendOtpDto {
  @IsString()
  @Transform(({ value }) =>
    typeof value === 'string' ? value.replace(/\D/g, '').slice(-10) : value,
  )
  @Matches(MOBILE_PATTERN, { message: 'mobile must be a valid 10-digit number' })
  mobile!: string;

  @IsOptional()
  @IsIn(AUTH_INTENTS)
  intent?: AuthIntent;

  /**
   * Which app is signing in, and so which profile a first login creates
   * (client, 27-11-2026). The trainer app sends INSTRUCTOR, so a trainer
   * registration lands in `instructor_profiles` and shows in the admin
   * panel's trainer list, not its customer list.
   *
   * Declared here rather than on `VerifyOtpDto` so `otp/send` can read it too:
   * the intent check below needs to know which profile to look for, and
   * refusing on send spares the SMS and shows the message on the login screen
   * instead of after the code is typed.
   *
   * Optional and CUSTOMER by default: the customer app and the website both
   * omit it, and so does every older build.
   */
  @IsOptional()
  @IsEnum(UserRole)
  role?: UserRole;
}

/**
 * The trainer registration form (page 09) — the only fields it asks for now
 * that the OTP pair did not already carry. Required when `intent` is REGISTER
 * and `role` is INSTRUCTOR; `assertIntentAllows` enforces that, because
 * class-validator cannot express "required only when another field says so"
 * without a custom constraint.
 *
 * No password: trainer sign-in is OTP only (client, 03-12-2026), so page 09's
 * Password / Confirm Password fields and pages 10-11 are deliberately dropped.
 */
export class RegistrationDto {
  @IsString()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @Length(1, 60)
  @Matches(NAME_PATTERN, { message: 'firstName must be a valid name' })
  firstName!: string;

  @IsString()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @Length(1, 60)
  @Matches(NAME_PATTERN, { message: 'lastName must be a valid name' })
  lastName!: string;

  @IsEmail()
  @Transform(({ value }) =>
    typeof value === 'string' ? value.trim().toLowerCase() : value,
  )
  @MaxLength(255)
  email!: string;
}

export class DeviceInfoDto {
  @IsEnum(DevicePlatform)
  platform!: DevicePlatform;

  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  deviceId!: string;

  @IsOptional()
  @IsString()
  @MaxLength(4096)
  fcmToken?: string;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  appVersion?: string;
}

export class VerifyOtpDto extends SendOtpDto {
  @IsString()
  @Length(OTP_LENGTH, OTP_LENGTH)
  @Matches(/^\d+$/, { message: 'code must be numeric' })
  code!: string;

  /**
   * Optional so a web login works; the app always sends it. ValidateNested +
   * Type are both required, or the global whitelisting pipe silently drops the
   * nested object instead of validating it.
   */
  @IsOptional()
  @ValidateNested()
  @Type(() => DeviceInfoDto)
  device?: DeviceInfoDto;

  /**
   * Carried only by a REGISTER verify — the name and email page 09 collected
   * while the code was in flight. `mobile` is already on this DTO, so the
   * form sends nothing twice.
   */
  @IsOptional()
  @ValidateNested()
  @Type(() => RegistrationDto)
  registration?: RegistrationDto;
}

export class RefreshTokenDto {
  @IsString()
  @IsNotEmpty()
  refreshToken!: string;
}

export class AdminLoginDto {
  @IsEmail()
  @Transform(({ value }) =>
    typeof value === 'string' ? value.trim().toLowerCase() : value,
  )
  email!: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(128)
  password!: string;
}

/**
 * `POST /auth/mobile/check` — "may this number use this door?", asked before
 * Firebase is sent to spend an SMS (client, 03-12-2026).
 *
 * Extends `SendOtpDto` for the shared mobile transform and the same
 * `role`/`intent` pair, so the two doors cannot disagree about what counts
 * as registered. Issues nothing and sends nothing.
 */
export class CheckMobileDto extends SendOtpDto {}
