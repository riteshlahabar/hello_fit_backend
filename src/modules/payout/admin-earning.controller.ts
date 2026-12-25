import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import type { Request } from 'express';
import {
  AllowAudience,
  CurrentUser,
  RequirePermissions,
} from '../../common/decorators/auth.decorators';
import { PayoutService } from './payout.service';
import { ListEarningsQueryDto, WithholdEarningDto } from './dto/payout.dto';
import { adminActorFrom } from '../instructor/instructor-actor';

/** Finance: the earnings ledger, and holding one earning out of the batches. */
@Controller('admin')
@AllowAudience('admin')
export class AdminEarningController {
  constructor(private readonly payouts: PayoutService) {}

  @Get('earnings')
  @RequirePermissions('finance:view')
  async listEarnings(@Query() query: ListEarningsQueryDto) {
    const { rows, meta } = await this.payouts.listEarnings(query);
    return { data: rows, meta };
  }

  /** Holds one earning out of every future batch. */
  @Post('earnings/:id/withhold')
  @RequirePermissions('finance:edit')
  @HttpCode(200)
  async withhold(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: WithholdEarningDto,
    @CurrentUser('id') adminUserId: string,
    @Req() req: Request,
  ) {
    return {
      data: await this.payouts.withholdEarning(
        id,
        dto,
        adminActorFrom(adminUserId, req),
      ),
      message: 'Earning withheld',
    };
  }

  @Post('earnings/:id/release')
  @RequirePermissions('finance:edit')
  @HttpCode(200)
  async release(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser('id') adminUserId: string,
    @Req() req: Request,
  ) {
    return {
      data: await this.payouts.releaseEarning(id, adminActorFrom(adminUserId, req)),
      message: 'Earning released',
    };
  }
}
