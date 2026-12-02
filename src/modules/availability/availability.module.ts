import { Module } from '@nestjs/common';
import { NotificationModule } from '../notification/notification.module';
import { AvailabilityController } from './availability.controller';
import { AvailabilityReminderService } from './availability-reminder.service';
import { AvailabilityService } from './availability.service';
import { AvailabilityReadService } from './range.reader';
import { AvailabilityRangeService } from './range.service';

/**
 * Three services over one table. `AvailabilityService` builds the **customer's**
 * slot grid from it; `AvailabilityReadService` and `AvailabilityRangeService`
 * are the **trainer's** own read and write, from page 67 (02-12-2026) — the
 * first thing in the project to write `availability_rules` at all.
 *
 * Imports nothing: `PrismaModule` and `SettingsModule` are both `@Global`, and
 * importing `TrainerAppModule` for its `InstructorContextService` would close a
 * cycle through `AssignmentModule`. `instructor-gate.ts` resolves the caller
 * locally instead.
 */
@Module({
  // `NotificationModule` for the Sunday reminder only. It does not close a
  // cycle: notification depends on nothing in here.
  imports: [NotificationModule],
  controllers: [AvailabilityController],
  providers: [
    AvailabilityService,
    AvailabilityReadService,
    AvailabilityRangeService,
    AvailabilityReminderService,
  ],
  exports: [AvailabilityService],
})
export class AvailabilityModule {}
