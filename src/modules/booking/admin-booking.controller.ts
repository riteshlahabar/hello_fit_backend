import {
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
} from '@nestjs/common';
import {
  AllowAudience,
  CurrentUser,
  RequirePermissions,
} from '../../common/decorators/auth.decorators';
import { BookingService } from './booking.service';
import { ListBookingsQueryDto } from './dto/admin-booking.dto';
import { formatBookingDates } from './admin-booking.view';
import { formatBookingDetail } from './admin-booking-detail.view';

/**
 * Booking management (PDF 6.6) plus payment confirmation.
 *
 * 6.6 asks for: view records, search, customer and provider references,
 * service/date/time/status, payment status, the acceptance-rejection-
 * cancellation record, permitted status actions, and detail for support. The
 * routes below cover those with Cancel, which moves money and so lives in
 * `payment/admin-cancel.controller.ts`; the status history on the detail
 * response is the record.
 *
 * Payment confirmation lives here until the Razorpay webhook exists — it is
 * also the permanent route for recording a cash or manual payment, so it does
 * not go away afterwards.
 */
@Controller('admin')
@AllowAudience('admin')
export class AdminBookingController {
  constructor(private readonly booking: BookingService) {}

  @Get('bookings')
  @RequirePermissions('bookings:view')
  async list(@Query() query: ListBookingsQueryDto) {
    const { rows, meta } = await this.booking.listForAdmin(query);
    return { data: formatBookingDates(rows), meta };
  }

  /** Sessions with their weekday, payments, and the status history. */
  @Get('bookings/:id')
  @RequirePermissions('bookings:view')
  async detail(@Param('id', ParseUUIDPipe) id: string) {
    // Formatted here and not in the service (hard rule 4,
    // `admin-booking.view.ts`).
    // `formatBookingDetail` adds `sessionDay` and collapses the per-session
    // history rows to one entry per change before running that same walk.
    return { data: formatBookingDetail(await this.booking.getForAdmin(id)) };
  }

  @RequirePermissions('finance:edit')
  @Post('bookings/:id/confirm-payment')
  async confirmPayment(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser('id') adminUserId: string,
  ) {
    const result = await this.booking.confirmPayment(id, adminUserId, 'ADMIN');

    return {
      data: result,
      message: 'Payment confirmed and sessions released for assignment',
    };
  }
}
