import {
  Controller,
  Get,
  HttpCode,
  Post,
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
import { IMPORT_MAX_BYTES, QuestionImportService } from './question-import.service';
import { ExportQuestionsQueryDto } from './dto/question.dto';

/**
 * Admin → Questionnaire import and export (every list screen: CSV, XLSX, XLS).
 * Same guards and `catalog:*` permissions as the CRUD routes. A separate
 * controller only to keep each file small; same `admin/questions` prefix.
 */
@Controller('admin/questions')
@AllowAudience('admin')
export class AdminQuestionIoController {
  constructor(private readonly io: QuestionImportService) {}

  /** The file itself, not the JSON envelope — `@Res()` bypasses the interceptor. */
  @Get('export')
  @RequirePermissions('catalog:export')
  async export(@Query() query: ExportQuestionsQueryDto, @Res() res: Response) {
    const file = await this.io.export(query.format, query);
    res.setHeader('Content-Type', file.contentType);
    res.setHeader('Content-Disposition', `attachment; filename="${file.filename}"`);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'no-store, private');
    res.send(file.buffer);
  }

  /**
   * Memory storage, nothing written to disk. Multer's limit is a hard stop at
   * the transport (+1 byte so the service, not Multer, names the error).
   */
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
    const actor = {
      adminUserId: user.id,
      ipAddress: req.ip,
      requestId: req.headers['x-request-id'] as string | undefined,
    };
    const result = await this.io.import(file, actor, hasPermission(user, 'catalog:edit'));
    return { data: result, message: importSummary(result) };
  }
}
