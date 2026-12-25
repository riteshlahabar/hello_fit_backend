import { Module } from '@nestjs/common';
import { AssignmentModule } from '../assignment/assignment.module';
import { NotificationModule } from '../notification/notification.module';
import { PaymentModule } from '../payment/payment.module';
import { TrainerAppModule } from '../trainer-app/trainer-app.module';
import { InstructorController } from './instructor.controller';
import { InstructorEarningsController } from './instructor-earnings.controller';
import { SessionActionsController } from './session-actions.controller';
import { SessionActionsService } from './session-actions.service';
import { SessionCheckInService } from './session-check-in.service';
import { SessionCheckOutService } from './session-check-out.service';
import { SessionCodeLock } from './session-code.lock';
import { SessionCompletionService } from './session-completion.service';
import { SessionDayService } from './session-day.service';
import { SessionEndReminderService } from './session-end-reminder.service';
import { SessionNoShowService } from './session-no-show.service';
import { SessionOwnershipService } from './session-ownership.service';
import { SessionStartService } from './session-start.service';
import { SessionService } from './session.service';

@Module({
  imports: [AssignmentModule, TrainerAppModule, PaymentModule, NotificationModule],
  controllers: [
    InstructorController,
    InstructorEarningsController,
    SessionActionsController,
  ],
  providers: [
    SessionService,
    SessionDayService,
    SessionCheckInService,
    SessionCheckOutService,
    SessionCompletionService,
    SessionOwnershipService,
    SessionStartService,
    SessionNoShowService,
    SessionEndReminderService,
    SessionActionsService,
    SessionCodeLock,
  ],
  exports: [SessionService],
})
export class SessionModule {}
