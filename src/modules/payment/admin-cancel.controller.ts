import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Req,
} from '@nestjs/common';
import type { Request } from 'express';
import {
  AllowAudience,
  CurrentUser,
  RequirePermissions,
} from '../../common/decorators/auth.decorators';
import { AdminCancelBookingDto } from '../booking/dto/admin-booking.dto';
import { adminActorFrom } from '../instructor/instructor-actor';
import { AdminCancelService } from './admin-cancel.service';

/**
 * The admin's Cancel on a booking. Here and not in `booking/`, because it
 * moves money: the refund is raised with the cancellation.
 */
@Controller('admin/bookings')
@AllowAudience('admin')
export class AdminCancelController {
  constructor(private readonly cancels: AdminCancelService) {}

  /** The sessions Cancel would end and what the customer would get back. */
  @Get(':id/cancel-preview')
  @RequirePermissions('bookings:edit')
  async preview(@Param('id', ParseUUIDPipe) id: string) {
    return { data: await this.cancels.preview(id) };
  }

  @Post(':id/cancel')
  @RequirePermissions('bookings:edit')
  @HttpCode(200)
  async cancel(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AdminCancelBookingDto,
    @CurrentUser('id') adminUserId: string,
    @Req() req: Request,
  ) {
    const { paid, ...data } = await this.cancels.cancel(
      id,
      dto.reason,
      adminActorFrom(adminUserId, req),
    );
    return { data, message: cancelledMessage(paid, data) };
  }
}

function cancelledMessage(
  paid: boolean,
  done: { cancelledSessions: number; refundAmount: number },
): string {
  const cancelled = `Cancelled ${done.cancelledSessions} session(s).`;
  if (done.refundAmount > 0) {
    return `${cancelled} ₹${done.refundAmount.toFixed(2)} refunded to the customer's wallet.`;
  }
  return paid
    ? `${cancelled} There was nothing left to refund.`
    : `${cancelled} The booking was not paid, so there was nothing to refund.`;
}
