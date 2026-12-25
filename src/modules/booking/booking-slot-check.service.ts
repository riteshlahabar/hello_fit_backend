import { ConflictException, Injectable } from '@nestjs/common';
import { ErrorCode } from '../../common/errors/error-codes';
import { AvailabilityService } from '../availability/availability.service';
import type { Occurrence } from './booking-occurrences';
import { PackageSlotsService } from './package-slots.service';
import type { CreateBookingDto } from './dto/booking.dto';

/** Refuses a booking whose chosen teacher is not free for every session. */
@Injectable()
export class BookingSlotCheckService {
  constructor(
    private readonly availability: AvailabilityService,
    private readonly packageSlots: PackageSlotsService,
  ) {}

  async assertTeacherFree(
    dto: CreateBookingDto,
    serviceId: string,
    addressId: string,
    occurrences: Occurrence[],
  ): Promise<void> {
    // If the customer picked a specific teacher, confirm they are still free
    // for every occurrence before taking any money.
    if (dto.instructorId) {
      for (const occurrence of occurrences) {
        const free = await this.availability.isSlotStillFree({
          instructorId: dto.instructorId,
          date: occurrence.date,
          fromMinute: occurrence.fromMinute,
          toMinute: occurrence.toMinute,
        });

        if (!free) {
          throw new ConflictException({
            code: ErrorCode.DUPLICATE_RESOURCE,
            message:
              'That teacher is no longer available for one of the selected slots.',
            details: {
              date: occurrence.date.toISOString().slice(0, 10),
              fromMinute: occurrence.fromMinute,
            },
          });
        }
      }
    }

    // Nobody else holds the times; now that the trainer published them, for
    // the last session as much as the first (client, 15-12-2026).
    if (dto.instructorId) {
      await this.packageSlots.assertAvailable(
        {
          serviceId,
          addressId,
          instructorId: dto.instructorId,
        },
        occurrences,
      );
    }
  }
}
