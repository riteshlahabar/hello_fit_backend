import { Module } from '@nestjs/common';
import { AssignmentModule } from '../assignment/assignment.module';
import { NotificationModule } from '../notification/notification.module';
import { AvailabilityModule } from '../availability/availability.module';
import { CouponModule } from '../coupon/coupon.module';
import { QuestionnaireModule } from '../questionnaire/questionnaire.module';
import { AdminBookingController } from './admin-booking.controller';
import { AdminBookingsService } from './admin-bookings.service';
import { BookingController } from './booking.controller';
import { BookingCreateService } from './booking-create.service';
import { BookingExpiryService } from './booking-expiry.service';
import { BookingNotifications } from './booking.notifications';
import { BookingPaymentService } from './booking-payment.service';
import { BookingQuoteService } from './booking-quote.service';
import { BookingReviveService } from './booking-revive.service';
import { BookingService } from './booking.service';
import { BookingSlotCheckService } from './booking-slot-check.service';
import { BookingWriterService } from './booking-writer.service';
import { CustomerBookingsService } from './customer-bookings.service';
import { PackageSlotsService } from './package-slots.service';
import { PricingResolver } from './pricing.resolver';

@Module({
  imports: [
    AvailabilityModule,
    AssignmentModule,
    CouponModule,
    NotificationModule,
    QuestionnaireModule,
  ],
  controllers: [BookingController, AdminBookingController],
  providers: [
    BookingService,
    BookingQuoteService,
    BookingCreateService,
    BookingSlotCheckService,
    BookingWriterService,
    BookingPaymentService,
    BookingReviveService,
    CustomerBookingsService,
    AdminBookingsService,
    BookingExpiryService,
    PricingResolver,
    PackageSlotsService,
    BookingNotifications,
  ],
  exports: [BookingService, BookingNotifications],
})
export class BookingModule {}
