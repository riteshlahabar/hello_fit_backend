import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Put,
  Query,
} from '@nestjs/common';
import {
  AllowAudience,
  RequirePermissions,
} from '../../common/decorators/auth.decorators';
import { ErrorCode } from '../../common/errors/error-codes';
import { UpsertTemplateDto } from './dto/notification.dto';
import { eventDefinition } from './events';
import { NotificationTemplateRepository } from './notification-template.repository';
import { unknownPlaceholders } from './render';

/** Template editing. */
@Controller('admin/notifications')
@AllowAudience('admin')
export class AdminNotificationTemplateController {
  constructor(private readonly repo: NotificationTemplateRepository) {}

  @Get('templates')
  @RequirePermissions('cms:view')
  async listTemplates(
    @Query('eventKey') eventKey?: string,
    @Query('channel') channel?: 'PUSH' | 'SMS' | 'EMAIL' | 'IN_APP',
  ) {
    const rows = await this.repo.listTemplates({ eventKey, channel });
    return { data: rows, meta: { count: rows.length } };
  }

  /**
   * Upsert by `(eventKey, channel, audience, locale)`.
   *
   * Two validations before saving, both of which exist because a notification
   * is unreviewed customer-facing output: the event must be real, and the copy
   * may only reference variables that event actually emits. Without the second,
   * a typo ships as a sentence with a hole in it.
   */
  @Put('templates')
  @RequirePermissions('cms:edit')
  async upsertTemplate(@Body() dto: UpsertTemplateDto) {
    const def = eventDefinition(dto.eventKey);
    if (!def) {
      throw new BadRequestException({
        code: ErrorCode.VALIDATION_FAILED,
        message: `Unknown event key: ${dto.eventKey}`,
      });
    }

    const text = [dto.title ?? '', dto.body, dto.deepLink ?? ''].join(' ');
    const unknown = unknownPlaceholders(text, def.variables);
    if (unknown.length > 0) {
      throw new BadRequestException({
        code: ErrorCode.VALIDATION_FAILED,
        message: `This event does not provide: ${unknown.join(', ')}`,
        details: { available: def.variables },
      });
    }

    const row = await this.repo.upsertTemplate({
      eventKey: dto.eventKey,
      channel: dto.channel,
      audience: dto.audience,
      locale: dto.locale ?? 'en',
      title: dto.title,
      body: dto.body,
      deepLink: dto.deepLink,
      providerRef: dto.providerRef,
      isActive: dto.isActive ?? true,
    });

    return { data: row, message: 'Template saved' };
  }

  /**
   * Soft-deletes a template. Delivery continues using the built-in default
   * copy, so removing a template degrades the wording rather than silencing
   * the event.
   */
  @Delete('templates/:id')
  @RequirePermissions('cms:delete')
  @HttpCode(200)
  async deleteTemplate(@Param('id', ParseUUIDPipe) id: string) {
    const existing = await this.repo.findTemplateById(id);
    if (!existing) {
      throw new BadRequestException({
        code: ErrorCode.NOT_FOUND,
        message: 'Template not found',
      });
    }
    await this.repo.softDeleteTemplate(id);
    return {
      data: { id, deleted: true },
      message: 'Template removed. The built-in copy will be used instead.',
    };
  }
}
