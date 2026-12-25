import { Module } from '@nestjs/common';
import { AvailabilityModule } from '../availability/availability.module';
import { NotificationModule } from '../notification/notification.module';
import { AdminAssignService } from './admin-assign.service';
import { AdminAssignmentController } from './admin-assignment.controller';
import { AssignmentNotifications } from './assignment.notifications';
import { AssignmentRepository } from './assignment.repository';
import { AssignmentService } from './assignment.service';
import { OfferAcceptService } from './offer-accept.service';
import { OfferCascadeService } from './offer-cascade.service';
import { OfferDeclineService } from './offer-decline.service';
import { OfferExpiryService } from './offer-expiry.service';
import { SessionMatchingRepository } from './session-matching.repository';
import { SessionMatchingService } from './session-matching.service';

@Module({
  imports: [AvailabilityModule, NotificationModule],
  controllers: [AdminAssignmentController],
  providers: [
    AssignmentService,
    OfferCascadeService,
    OfferAcceptService,
    OfferDeclineService,
    AdminAssignService,
    SessionMatchingService,
    SessionMatchingRepository,
    AssignmentRepository,
    OfferExpiryService,
    AssignmentNotifications,
  ],
  exports: [AssignmentService],
})
export class AssignmentModule {}
