import { Type } from 'class-transformer';
import {
  IsEnum,
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
  ValidateNested,
} from 'class-validator';
import { UserRole } from '../../../generated/prisma/enums';
import {
  AUTH_INTENTS,
  DeviceInfoDto,
  RegistrationDto,
  type AuthIntent,
} from './auth.dto';

/**
 * `POST /auth/firebase/verify` — the app has already done the OTP with
 * Firebase and holds an ID token (client, 03-12-2026).
 *
 * Carries no `mobile`: the number is read out of the signed token, never off
 * the request body. Taking it from the body would make the whole route a
 * sign-in-as-anyone hole.
 *
 * Everything else mirrors `VerifyOtpDto`, because the two doors land in the
 * same `SignInService` and must offer it the same choices.
 */
export class FirebaseSignInDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(4096)
  idToken!: string;

  @IsOptional()
  @IsIn(AUTH_INTENTS)
  intent?: AuthIntent;

  @IsOptional()
  @IsEnum(UserRole)
  role?: UserRole;

  @IsOptional()
  @ValidateNested()
  @Type(() => DeviceInfoDto)
  device?: DeviceInfoDto;

  @IsOptional()
  @ValidateNested()
  @Type(() => RegistrationDto)
  registration?: RegistrationDto;
}
