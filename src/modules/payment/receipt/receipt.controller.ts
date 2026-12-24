import { Controller, Get, Param, ParseUUIDPipe, Res } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import type { Response } from 'express';
import {
  AllowAudience,
  CurrentUser,
  Roles,
} from '../../../common/decorators/auth.decorators';
import { ReceiptService } from './receipt.service';

/**
 * `GET /app/customer/invoices/:bookingId/pdf`, beside the JSON
 * `invoices/:bookingId` and keyed the same way.
 *
 * Bearer token only. There is no signed or token-in-the-address form: an
 * address ends up in history and logs, and this file has a name on it.
 */
@Controller('app/customer')
@AllowAudience('app')
@Roles('CUSTOMER')
export class ReceiptController {
  constructor(private readonly receipts: ReceiptService) {}

  /** Drawing a page costs more than a read, so tighter than the baseline. */
  @Get('invoices/:bookingId/pdf')
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  async download(
    @Param('bookingId', ParseUUIDPipe) bookingId: string,
    @CurrentUser('id') userId: string,
    @Res() res: Response,
  ): Promise<void> {
    const { fileName, body } = await this.receipts.forBooking(
      userId,
      bookingId,
    );

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${fileName}"`);
    res.setHeader('Cache-Control', 'no-store, private');
    res.send(body);
  }
}
