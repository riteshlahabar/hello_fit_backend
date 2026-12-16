import {
  Body,
  Controller,
  Delete,
  Param,
  ParseUUIDPipe,
  Req,
} from '@nestjs/common';
import type { Request } from 'express';
import {
  AllowAudience,
  CurrentUser,
  RequirePermissions,
} from '../../common/decorators/auth.decorators';
import { adminActorFrom } from '../instructor/instructor-actor';
import { AccountRemovalService } from './account-removal.service';
import { BookingRemovalService } from './booking-removal.service';
import { RemoveRecordDto } from './remove-record.dto';

/** Every permission here is Super Admin only by default (client, 16-12-2026). */
@Controller('admin')
@AllowAudience('admin')
export class RecordRemovalController {
  constructor(
    private readonly accounts: AccountRemovalService,
    private readonly bookings: BookingRemovalService,
  ) {}

  @Delete('customers/:id')
  @RequirePermissions('customers:delete')
  async removeCustomer(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: RemoveRecordDto,
    @CurrentUser('id') adminId: string,
    @Req() req: Request,
  ) {
    const actor = adminActorFrom(adminId, req);
    return {
      data: await this.accounts.removeCustomer(id, dto.reason, actor),
      message: 'Customer deleted',
    };
  }

  @Delete('instructors/:id')
  @RequirePermissions('instructors:delete')
  async removeInstructor(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: RemoveRecordDto,
    @CurrentUser('id') adminId: string,
    @Req() req: Request,
  ) {
    const actor = adminActorFrom(adminId, req);
    return {
      data: await this.accounts.removeInstructor(id, dto.reason, actor),
      message: 'Trainer deleted',
    };
  }

  @Delete('bookings/:id')
  @RequirePermissions('bookings:delete')
  async removeBooking(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: RemoveRecordDto,
    @CurrentUser('id') adminId: string,
    @Req() req: Request,
  ) {
    const actor = adminActorFrom(adminId, req);
    return {
      data: await this.bookings.removeBooking(id, dto.reason, actor),
      message: 'Booking deleted',
    };
  }
}
