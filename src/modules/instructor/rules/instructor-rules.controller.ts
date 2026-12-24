import {
  Body,
  Controller,
  Get,
  HttpCode,
  Post,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  AllowAudience,
  CurrentUser,
  Roles,
} from '../../../common/decorators/auth.decorators';
import type { UploadedFileLike } from '../instructor-actor';
import { SignRulesDto } from './rules-signature.dto';
import { RulesSignatureService } from './rules-signature.service';

/**
 * Reading and signing the Rules & Regulations. The trainer comes from the
 * token; no instructor id is accepted anywhere here.
 */
@Controller('app/instructor')
@AllowAudience('app')
@Roles('INSTRUCTOR')
export class InstructorRulesController {
  constructor(private readonly signatures: RulesSignatureService) {}

  @Get('rules')
  async rules(@CurrentUser('id') userId: string) {
    return { data: await this.signatures.rulesFor(userId) };
  }

  /**
   * Multipart: `file` (PNG) and `rulesVersion`. The limit here is the hard
   * stop; the service applies the real one and answers with a clear reason.
   */
  @Post('rules-signature')
  @HttpCode(200)
  @UseInterceptors(
    FileInterceptor('file', { limits: { fileSize: 1024 * 1024, files: 1 } }),
  )
  async sign(
    @CurrentUser('id') userId: string,
    @Body() dto: SignRulesDto,
    @UploadedFile() file: UploadedFileLike | undefined,
  ) {
    return {
      data: await this.signatures.sign(userId, dto.rulesVersion, file),
      message: 'Rules signed',
    };
  }
}
