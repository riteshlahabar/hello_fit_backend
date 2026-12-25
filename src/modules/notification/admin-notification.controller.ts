import {
  Controller,
  Get,
  HttpCode,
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
import { NotificationService } from './notification.service';
import { listEventDefinitions } from './events';

/**
 * Notification administration: the event catalogue, template editing and the
 * delivery outbox.
 *
 * The outbox screen is the point of the whole design — "did the customer get
 * the reminder" is answerable from a table, with the rendered copy, the
 * attempt count and the provider's error, rather than from a log grep.
 */
@Controller('admin/notifications')
@AllowAudience('admin')
export class AdminNotificationController {
  constructor(private readonly notifications: NotificationService) {}

  /**
   * The spec chapter-9 matrix as the admin panel renders it: every event, its
   * audiences, channels and available placeholders. Drives the template editor,
   * so ops never has to guess an event key or a variable name.
   */
  @Get('events')
  @RequirePermissions('cms:view')
  events() {
    const data = listEventDefinitions().map((def) => ({
      eventKey: def.eventKey,
      description: def.description,
      promotional: def.promotional ?? false,
      priority: def.priority ?? 'normal',
      variables: def.variables,
      channels: {
        customer: def.customer ?? [],
        instructor: def.instructor ?? [],
        admin: def.admin ?? [],
      },
    }));
    return { data, meta: { count: data.length } };
  }

  // -------------------------------------------------------------- admin bell

  /**
   * The admin panel's own notification list. Separate from
   * `/app/notifications` because the recipient is an `AdminUser`, not a
   * `User` — the two have different id spaces and cannot share a route.
   */
  @Get('inbox')
  @RequirePermissions('dashboard:view')
  async inbox(
    @CurrentUser('id') adminUserId: string,
    @Query('unreadOnly') unreadOnly?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    const { rows, meta } = await this.notifications.listInAppForAdmin(
      adminUserId,
      unreadOnly === 'true',
      Math.max(1, Number(page) || 1),
      Math.min(Math.max(1, Number(limit) || 20), 100),
    );
    return { data: rows, meta };
  }

  @Post('inbox/:id/read')
  @RequirePermissions('dashboard:view')
  @HttpCode(200)
  async readInbox(
    @CurrentUser('id') adminUserId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return {
      data: await this.notifications.markReadForAdmin(adminUserId, id),
    };
  }
}
