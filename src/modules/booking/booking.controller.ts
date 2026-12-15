import {
  BadRequestException,
  Body,
  Controller,
  Get,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
} from '@nestjs/common';
import { BookingService } from './booking.service';
import { PackageSlotsService } from './package-slots.service';
import { AvailabilityService } from '../availability/availability.service';
import { PrismaService } from '../../prisma/prisma.service';
import { ErrorCode } from '../../common/errors/error-codes';
import { parseCalendarDate } from '../../common/dates/calendar';
import {
  AllowAudience,
  CurrentUser,
  Roles,
} from '../../common/decorators/auth.decorators';
import {
  CreateBookingDto,
  FindSlotDatesDto,
  FindSlotsDto,
  ListMyBookingsQueryDto,
  QuoteBookingDto,
} from './dto/booking.dto';

/**
 * Customer-facing booking endpoints. Every route resolves the caller's
 * customer profile from the token rather than trusting an id in the payload —
 * that is what stops one customer reading or booking against another.
 */
@Controller('app/customer')
@AllowAudience('app')
@Roles('CUSTOMER')
export class BookingController {
  constructor(
    private readonly booking: BookingService,
    private readonly availability: AvailabilityService,
    private readonly packageSlots: PackageSlotsService,
    private readonly prisma: PrismaService,
  ) {}

  /** Slot grid for a service, date and address (spec 3.1 step 4). */
  @Get('slots')
  async slots(@Query() query: FindSlotsDto, @CurrentUser('id') userId: string) {
    await this.resolveCustomerId(userId);

    const { date, ...where } = query;
    const slots = await this.packageSlots.slots(where, this.parseDate(date));

    return {
      data: slots,
      meta: { count: slots.length, date: query.date },
      message: await this.emptyGridMessage(slots.length, query.instructorId),
    };
  }

  /**
   * The days the calendar lets the customer pick (client, 15-12-2026), from
   * today to the booking horizon. A day left out is greyed out: the trainer
   * has no availability for it, or for a later session of the package.
   */
  @Get('slots/dates')
  async slotDates(
    @Query() query: FindSlotDatesDto,
    @CurrentUser('id') userId: string,
  ) {
    await this.resolveCustomerId(userId);
    const { dates, from, to } = await this.packageSlots.openDates(query);

    return { data: dates, meta: { count: dates.length, from, to } };
  }

  /**
   * Why the grid is empty, when it is.
   *
   * Two very different causes read identically to a customer: this provider
   * has never published availability, or they have and this day is full. Since
   * 02-12-2026 the first is a real state — a provider with no saved range
   * offers nothing (`default-window.ts`) — so it is worth one extra query to
   * name it. Only on the empty-and-a-provider-was-chosen path.
   */
  private async emptyGridMessage(
    count: number,
    instructorId: string | undefined,
  ): Promise<string | null> {
    if (count > 0) return null;
    if (!instructorId) return 'No slots available for this date';

    const published =
      await this.availability.hasPublishedAvailability(instructorId);

    return published
      ? 'No slots available for this date'
      : 'This trainer has not published their availability yet';
  }

  /** Price breakup before payment. Creates nothing. */
  @Post('bookings/quote')
  async quote(@Body() dto: QuoteBookingDto, @CurrentUser('id') userId: string) {
    const customerId = await this.resolveCustomerId(userId);
    return { data: await this.booking.quote(customerId, dto) };
  }

  /** Creates the booking and its sessions in PENDING_PAYMENT. */
  @Post('bookings')
  async create(
    @Body() dto: CreateBookingDto,
    @CurrentUser('id') userId: string,
  ) {
    const customerId = await this.resolveCustomerId(userId);
    const booking = await this.booking.create(customerId, dto);

    return {
      data: booking,
      message: 'Booking created. Complete payment to confirm.',
    };
  }

  @Get('bookings')
  async list(
    @CurrentUser('id') userId: string,
    @Query() query: ListMyBookingsQueryDto,
  ) {
    const customerId = await this.resolveCustomerId(userId);
    const bookings = await this.booking.listForCustomer(customerId, query);

    return { data: bookings, meta: { count: bookings.length } };
  }

  @Get('bookings/:id')
  async detail(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser('id') userId: string,
  ) {
    const customerId = await this.resolveCustomerId(userId);
    return { data: await this.booking.getForCustomer(customerId, id) };
  }

  /**
   * The token carries the User id; bookings hang off CustomerProfile. Doing
   * this lookup here keeps the ownership rule in one place.
   */
  private async resolveCustomerId(userId: string): Promise<string> {
    const profile = await this.prisma.customerProfile.findFirst({
      where: { userId, deletedAt: null },
      select: { id: true, isBlocked: true, blockReason: true },
    });

    if (!profile) {
      throw new NotFoundException({
        code: ErrorCode.NOT_FOUND,
        message: 'Complete your profile before booking',
      });
    }

    if (profile.isBlocked) {
      throw new BadRequestException({
        code: ErrorCode.FORBIDDEN,
        message:
          profile.blockReason ?? 'This account cannot make bookings. Contact support.',
      });
    }

    return profile.id;
  }

  private parseDate(value: string): Date {
    try {
      return parseCalendarDate(value);
    } catch {
      throw new BadRequestException({
        code: ErrorCode.VALIDATION_FAILED,
        message: 'date must be a valid ISO date (YYYY-MM-DD)',
      });
    }
  }
}
