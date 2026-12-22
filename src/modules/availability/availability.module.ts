import { Module } from '@nestjs/common';
import { NotificationModule } from '../notification/notification.module';
import { AvailabilityController } from './availability.controller';
import { AvailabilityReminderService } from './availability-reminder.service';
import { AvailabilityService } from './availability.service';
import { AdminAvailabilityReadService } from './admin-availability.reader';
import { AvailabilityReadService } from './range.reader';
import { AvailabilityRangeService } from './range.service';
import { SessionGapService } from './session-gap.service';
import { SlotDaysService } from './slot-days.service';

/**
 * Five services over one table. `SlotDaysService` builds the **customer's**
 * slot grid and open dates from it; `AvailabilityService` re-checks one slot; `AvailabilityReadService` and `AvailabilityRangeService`
 * are the **trainer's** own read and write, from page 67 (02-12-2026) — the
 * first thing in the project to write `availability_rules` at all; and
 * `AdminAvailabilityReadService` is the **admin** read-back on the Trainer View
 * page (04-12-2026), exported because `InstructorModule` composes that payload.
 * `SessionGapService` writes the trainer's break between sessions, on the
 * profile row (22-12-2026).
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
    SessionGapService,
    AvailabilityReminderService,
    AdminAvailabilityReadService,
    SlotDaysService,
  ],
  exports: [AvailabilityService, SlotDaysService, AdminAvailabilityReadService],
})
export class AvailabilityModule {}
