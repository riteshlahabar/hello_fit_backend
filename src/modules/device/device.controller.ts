import { Body, Controller, HttpCode, HttpStatus, Put } from '@nestjs/common';
import {
  AllowAudience,
  CurrentUser,
} from '../../common/decorators/auth.decorators';
import { DeviceService } from './device.service';
import { RegisterDeviceTokenDto } from './dto/device.dto';

/**
 * The handset's own device row. Both apps call this, so no `@Roles` — a
 * customer and a trainer register a token exactly the same way.
 *
 * `PUT` rather than `POST`: FCM calls `onTokenRefresh` whenever it feels like
 * it, and the app replays the current token on every cold start, so the route
 * is hit repeatedly with the same body and must stay idempotent.
 */
@Controller('app/devices')
@AllowAudience('app')
export class DeviceController {
  constructor(private readonly devices: DeviceService) {}

  @Put('token')
  @HttpCode(HttpStatus.OK)
  async registerToken(
    @CurrentUser('id') userId: string,
    @Body() dto: RegisterDeviceTokenDto,
  ) {
    await this.devices.claimToken(userId, dto.fcmToken);
    await this.devices.register(userId, dto);

    return { data: null, message: 'Device token registered' };
  }
}
