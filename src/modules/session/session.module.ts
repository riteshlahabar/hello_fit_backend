import { Module } from '@nestjs/common';
import { AssignmentModule } from '../assignment/assignment.module';
import { NotificationModule } from '../notification/notification.module';
import { PaymentModule } from '../payment/payment.module';
import { TrainerAppModule } from '../trainer-app/trainer-app.module';
import { InstructorController } from './instructor.controller';
import { SessionActionsController } from './session-actions.controller';
import { SessionActionsService } from './session-actions.service';
import { SessionCodeLock } from './session-code.lock';
import { SessionEndReminderService } from './session-end-reminder.service';
import { SessionNoShowService } from './session-no-show.service';
import { SessionStartService } from './session-start.service';
import { SessionService } from './session.service';

@Module({
  imports: [AssignmentModule, TrainerAppModule, PaymentModule, NotificationModule],
  controllers: [InstructorController, SessionActionsController],
  providers: [
    SessionService,
    SessionStartService,
    SessionNoShowService,
    SessionEndReminderService,
    SessionActionsService,
    SessionCodeLock,
  ],
  exports: [SessionService],
})
export class SessionModule {}
