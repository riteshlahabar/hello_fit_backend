import { Module } from '@nestjs/common';
import { AccountRemovalService } from './account-removal.service';
import { BookingRemovalService } from './booking-removal.service';
import { RecordRemovalController } from './record-removal.controller';

/** Admin delete for customers, trainers and bookings. */
@Module({
  controllers: [RecordRemovalController],
  providers: [AccountRemovalService, BookingRemovalService],
})
export class RecordRemovalModule {}
