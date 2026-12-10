import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
  Req,
} from '@nestjs/common';
import type { Request } from 'express';
import {
  AllowAudience,
  CurrentUser,
  RequirePermissions,
} from '../../common/decorators/auth.decorators';
import { AdminQuestionService, type AdminActor } from './admin-question.service';
import {
  ListQuestionsQueryDto,
  ReorderQuestionsDto,
  SaveQuestionDto,
} from './dto/question.dto';

/**
 * Admin → Questionnaire (client docx "Mandatory Questioner", 10-12-2026).
 *
 * The existing `catalog:*` permissions: the questionnaire belongs to the
 * booking of a service, the same desk that edits services and packages.
 * `order` is declared before `:id` so it is never read as an id.
 */
@Controller('admin/questions')
@AllowAudience('admin')
export class AdminQuestionnaireController {
  constructor(private readonly questions: AdminQuestionService) {}

  @Get()
  @RequirePermissions('catalog:view')
  async list(@Query() query: ListQuestionsQueryDto) {
    const { rows, meta } = await this.questions.list(query);
    return { data: rows, meta };
  }

  @Post()
  @RequirePermissions('catalog:create')
  async create(
    @Body() dto: SaveQuestionDto,
    @CurrentUser('id') userId: string,
    @Req() req: Request,
  ) {
    return {
      data: await this.questions.create(dto, this.actor(userId, req)),
      message: 'Question added',
    };
  }

  @Put('order')
  @RequirePermissions('catalog:edit')
  async reorder(
    @Body() dto: ReorderQuestionsDto,
    @CurrentUser('id') userId: string,
    @Req() req: Request,
  ) {
    const { rows, meta } = await this.questions.reorder(dto.ids, this.actor(userId, req));
    return { data: rows, meta, message: 'Order saved' };
  }

  @Put(':id')
  @RequirePermissions('catalog:edit')
  async update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: SaveQuestionDto,
    @CurrentUser('id') userId: string,
    @Req() req: Request,
  ) {
    return {
      data: await this.questions.update(id, dto, this.actor(userId, req)),
      message: 'Question saved',
    };
  }

  @Delete(':id')
  @RequirePermissions('catalog:delete')
  async remove(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser('id') userId: string,
    @Req() req: Request,
  ) {
    return {
      data: await this.questions.remove(id, this.actor(userId, req)),
      message: 'Question deleted',
    };
  }

  private actor(userId: string, req: Request): AdminActor {
    return {
      adminUserId: userId,
      ipAddress: req.ip,
      requestId: req.headers['x-request-id'] as string | undefined,
    };
  }
}
