import {
  BadRequestException,
  Body,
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
import { ErrorCode } from '../../common/errors/error-codes';
import { ListOutboxQueryDto, TestNotificationDto } from './dto/notification.dto';
import { eventDefinition } from './events';
import { NotificationRepository } from './notification.repository';
import { NotificationService } from './notification.service';

/** The delivery outbox, its retry button and the test send. */
@Controller('admin/notifications')
@AllowAudience('admin')
export class AdminNotificationOutboxController {
  constructor(
    private readonly notifications: NotificationService,
    private readonly repo: NotificationRepository,
  ) {}

  @Get('outbox')
  @RequirePermissions('reports:view')
  async outbox(@Query() query: ListOutboxQueryDto) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const { rows, total } = await this.repo.listOutbox({
      status: query.status,
      channel: query.channel,
      eventKey: query.eventKey,
      userId: query.userId,
      skip: (page - 1) * limit,
      take: limit,
    });
    return {
      data: rows,
      meta: { page, limit, total, pages: Math.max(1, Math.ceil(total / limit)) },
    };
  }

  /** Puts a failed row back in the queue with its attempt count reset. */
  @Post('outbox/:id/retry')
  @RequirePermissions('reports:edit')
  @HttpCode(200)
  async retry(@Param('id', ParseUUIDPipe) id: string) {
    return {
      data: await this.repo.requeue(id),
      message: 'Queued for another attempt',
    };
  }

  /**
   * Sends one event to the calling admin, so copy and delivery can be checked
   * before an event fires for real. Routed through `emit` rather than the
   * sender directly — a test that skips the rendering and preference layers
   * would not prove anything about what a customer receives.
   */
  @Post('test')
  @RequirePermissions('cms:edit')
  @HttpCode(200)
  async test(
    @Body() dto: TestNotificationDto,
    @CurrentUser('id') adminUserId: string,
  ) {
    if (!eventDefinition(dto.eventKey)) {
      throw new BadRequestException({
        code: ErrorCode.VALIDATION_FAILED,
        message: `Unknown event key: ${dto.eventKey}`,
      });
    }

    // An admin token's subject is an AdminUser id, which has no devices and no
    // User row, so `admin: true` fans out to the users holding the ADMIN role
    // instead. Noted because it is not what the parameter name suggests.
    void adminUserId;

    const result = await this.notifications.emit(dto.eventKey, {
      data: dto.data ?? {},
      admin: true,
    });

    return {
      data: result,
      message:
        result.queued + result.inApp === 0
          ? 'Nothing was queued — this event has no admin audience in the matrix.'
          : 'Test notification queued',
    };
  }
}
