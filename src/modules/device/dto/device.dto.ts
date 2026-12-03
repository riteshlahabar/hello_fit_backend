import {
  IsEnum,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';
import { DevicePlatform } from '../../../generated/prisma/enums';

/**
 * `PUT /app/devices/token` — the same fields login sends, except `fcmToken` is
 * **required**. A call with no token is the app asking to be *un*registered,
 * which is what `logout` is for; accepting it here would quietly null the
 * token of a signed-in handset and kill its push.
 *
 * Deliberately **not** `extends DeviceInfoDto`: class-validator merges a
 * parent's constraints into the child, so the parent's `@IsOptional()` on
 * `fcmToken` survives any override and lets a body with no token through.
 * Four duplicated lines are the cheaper half of that trade.
 */
export class RegisterDeviceTokenDto {
  @IsEnum(DevicePlatform)
  platform!: DevicePlatform;

  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  deviceId!: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(4096)
  fcmToken!: string;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  appVersion?: string;
}
