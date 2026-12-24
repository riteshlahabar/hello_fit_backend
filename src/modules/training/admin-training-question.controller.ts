import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
  Req,
  Res,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Request, Response } from 'express';
import {
  AllowAudience,
  CurrentUser,
  RequirePermissions,
} from '../../common/decorators/auth.decorators';
import type { AuthenticatedUser } from '../../common/auth/auth.types';
import { hasPermission } from '../../common/guards/has-permission';
import { importSummary } from '../../common/tabular/import-plan';
import type { UploadedSheet } from '../../common/tabular/tabular-reader';
import { adminActorFrom } from '../instructor/instructor-actor';
import { AdminTrainingQuestionService } from './admin-training-question.service';
import {
  ExportTrainingQuestionsQueryDto,
  ListTrainingQuestionsQueryDto,
  SaveTrainingQuestionDto,
} from './dto/training-question.dto';
import { IMPORT_MAX_BYTES, TrainingQuestionIoService } from './training-question-io.service';

/**
 * Admin → Training Questions (client, 24-12-2026): the Yes/No questions a
 * trainer answers after approval. The same `catalog:*` permissions as the
 * customer's Mandatory Questions.
 */
@Controller('admin/training-questions')
@AllowAudience('admin')
export class AdminTrainingQuestionController {
  constructor(
    private readonly questions: AdminTrainingQuestionService,
    private readonly io: TrainingQuestionIoService,
  ) {}

  @Get()
  @RequirePermissions('catalog:view')
  async list(@Query() query: ListTrainingQuestionsQueryDto) {
    const { rows, meta } = await this.questions.list(query);
    return { data: rows, meta };
  }

  /** The file itself, not the JSON envelope: `@Res()` bypasses the interceptor. */
  @Get('export')
  @RequirePermissions('catalog:export')
  async export(@Query() query: ExportTrainingQuestionsQueryDto, @Res() res: Response) {
    const file = await this.io.export(query.format, query);
    res.setHeader('Content-Type', file.contentType);
    res.setHeader('Content-Disposition', `attachment; filename="${file.filename}"`);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'no-store, private');
    res.send(file.buffer);
  }

  /** Memory storage; +1 byte so the service, not Multer, names the error. */
  @Post('import')
  @RequirePermissions('catalog:create')
  @HttpCode(200)
  @UseInterceptors(
    FileInterceptor('file', { limits: { fileSize: IMPORT_MAX_BYTES + 1, files: 1 } }),
  )
  async import(
    @UploadedFile() file: UploadedSheet | undefined,
    @CurrentUser() user: AuthenticatedUser,
    @Req() req: Request,
  ) {
    const result = await this.io.import(
      file,
      adminActorFrom(user.id, req),
      hasPermission(user, 'catalog:edit'),
    );
    return { data: result, message: importSummary(result) };
  }

  @Post()
  @RequirePermissions('catalog:create')
  async create(
    @Body() dto: SaveTrainingQuestionDto,
    @CurrentUser('id') userId: string,
    @Req() req: Request,
  ) {
    return {
      data: await this.questions.create(dto, adminActorFrom(userId, req)),
      message: 'Question added',
    };
  }

  @Put(':id')
  @RequirePermissions('catalog:edit')
  async update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: SaveTrainingQuestionDto,
    @CurrentUser('id') userId: string,
    @Req() req: Request,
  ) {
    return {
      data: await this.questions.update(id, dto, adminActorFrom(userId, req)),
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
      data: await this.questions.remove(id, adminActorFrom(userId, req)),
      message: 'Question deleted',
    };
  }
}
