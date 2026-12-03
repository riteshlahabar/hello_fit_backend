import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import type { DeviceInfoDto } from '../auth/dto/auth.dto';

/**
 * Device registration — one row per `(userId, deviceId)`, carrying the FCM
 * token the notification module sends push to.
 *
 * Two callers register the same row and must not drift, which is why the
 * upsert lives here rather than in `AuthService`:
 *
 * - **Login** (`auth/otp/verify`) registers the device with whatever token the
 *   app held at that moment.
 * - **`PUT /app/devices/token`** registers it again whenever FCM rotates the
 *   token — on reinstall, on clear-data, and periodically on its own schedule.
 *   Without this second door a rotated token is never learnt and the handset
 *   silently stops receiving push until the next sign-in.
 *
 * `revokedAt: null` on update is deliberate: signing out revokes the row and
 * nulls its token (`AuthService.logout`), so signing back in on the same
 * handset has to bring it back rather than leave a dead row behind.
 */
@Injectable()
export class DeviceService {
  constructor(private readonly prisma: PrismaService) {}

  async register(userId: string, device: DeviceInfoDto): Promise<void> {
    await this.prisma.device.upsert({
      where: { userId_deviceId: { userId, deviceId: device.deviceId } },
      create: {
        userId,
        platform: device.platform,
        deviceId: device.deviceId,
        fcmToken: device.fcmToken,
        appVersion: device.appVersion,
        lastSeenAt: new Date(),
      },
      update: {
        platform: device.platform,
        fcmToken: device.fcmToken,
        appVersion: device.appVersion,
        lastSeenAt: new Date(),
        revokedAt: null,
      },
    });
  }

  /**
   * Clears this token from **every** row that holds it, not just this user's.
   *
   * A handset that was signed in as someone else still has their row pointing
   * at the token FCM has now handed to the current user. Leaving it would send
   * the previous user's notifications to this screen, so the stale rows lose
   * the token as a side effect of the new owner claiming it.
   */
  async claimToken(userId: string, fcmToken: string): Promise<void> {
    await this.prisma.device.updateMany({
      where: { fcmToken, userId: { not: userId } },
      data: { fcmToken: null },
    });
  }
}
