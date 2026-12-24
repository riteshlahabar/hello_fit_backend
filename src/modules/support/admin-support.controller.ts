import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Query,
  Req,
  Res,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import {
  AllowAudience,
  CurrentUser,
  RequirePermissions,
} from '../../common/decorators/auth.decorators';
import { AdminSupportService } from './admin-support.service';
import {
  ExportSupportMessagesQueryDto,
  ListSupportMessagesQueryDto,
  SetSupportStatusDto,
} from './dto/admin-support.dto';

/**
 * Admin -> Support Messages. The `support` permissions are the seed's own:
 * Operations Manager holds all of them, Support Agent view and edit.
 */
@Controller('admin/support/messages')
@AllowAudience('admin')
export class AdminSupportController {
  constructor(private readonly support: AdminSupportService) {}

  @RequirePermissions('support:view')
  @Get()
  async list(@Query() query: ListSupportMessagesQueryDto) {
    const { rows, meta } = await this.support.list(query);
    return { data: rows, meta };
  }

  /** The file itself, not the JSON envelope: `@Res()` bypasses the interceptor. */
  @RequirePermissions('support:view', 'support:export')
  @Get('export')
  async export(
    @Query() query: ExportSupportMessagesQueryDto,
    @Res() res: Response,
  ) {
    const file = await this.support.export(query);
    res.setHeader('Content-Type', file.contentType);
    res.setHeader('Content-Disposition', `attachment; filename="${file.filename}"`);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'no-store, private');
    res.send(file.buffer);
  }

  @RequirePermissions('support:edit')
  @Patch(':id/status')
  async setStatus(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: SetSupportStatusDto,
    @CurrentUser('id') adminUserId: string,
    @Req() req: Request,
  ) {
    return {
      data: await this.support.setStatus(id, dto.status, {
        adminUserId,
        ipAddress: req.ip,
        requestId: req.headers['x-request-id'] as string | undefined,
      }),
      message:
        dto.status === 'SOLVED' ? 'Marked as solved' : 'Moved back to New',
    };
  }
}
