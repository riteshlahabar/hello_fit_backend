import { Module } from '@nestjs/common';
import { DeviceController } from './device.controller';
import { DeviceService } from './device.service';

/**
 * Device registration and FCM token upkeep. Exported because `AuthModule`
 * registers the same row at login — one upsert, two callers.
 */
@Module({
  controllers: [DeviceController],
  providers: [DeviceService],
  exports: [DeviceService],
})
export class DeviceModule {}
