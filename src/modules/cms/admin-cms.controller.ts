import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Post,
  Put,
  Req,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Request } from 'express';
import {
  AllowAudience,
  CurrentUser,
  RequirePermissions,
} from '../../common/decorators/auth.decorators';
import type { UploadedFileLike } from '../instructor/instructor-actor';
import { CmsImageService } from './cms-image.service';
import { CmsService, type AdminActor } from './cms.service';
import { UpdateHomeBannerDto } from './dto/home-banner.dto';

/**
 * Settings → Home Banner in the admin panel (PDF 6.11 Content Management).
 *
 * Five routes on one record. There is no list and no create: the client asked
 * for one banner and no slider (02-12-2026), so the screen edits the row the
 * seed made and the API offers no way to make a second.
 *
 * Permissions are the existing `cms:*` pair, already seeded and already used
 * by the notification templates — a content screen is not a new department.
 */
@Controller('admin/content')
@AllowAudience('admin')
export class AdminCmsController {
  constructor(
    private readonly cms: CmsService,
    private readonly images: CmsImageService,
  ) {}

  @Get('home-banner')
  @RequirePermissions('cms:view')
  async read() {
    return { data: await this.cms.getHomeBanner() };
  }

  @Put('home-banner')
  @RequirePermissions('cms:edit')
  async save(
    @Body() dto: UpdateHomeBannerDto,
    @CurrentUser('id') userId: string,
    @Req() req: Request,
  ) {
    return {
      data: await this.cms.updateHomeBanner(dto, this.actor(userId, req)),
      message: 'Banner saved',
    };
  }

  @Post('home-banner/reset')
  @RequirePermissions('cms:edit')
  @HttpCode(200)
  async reset(@CurrentUser('id') userId: string, @Req() req: Request) {
    return {
      data: await this.cms.resetHomeBanner(this.actor(userId, req)),
      message: 'Banner reset to the default copy',
    };
  }

  /**
   * Memory storage, straight through to the storage port — the same stance
   * the KYC upload takes, and for the same reason: no copy of the file is
   * left on the app server's disk. The limit here is a hard stop at the
   * transport; `CmsImageService` re-checks it to return a proper error code
   * rather than Multer's.
   */
  @Post('home-banner/image')
  @RequirePermissions('cms:edit')
  @HttpCode(200)
  @UseInterceptors(
    FileInterceptor('file', { limits: { fileSize: 5 * 1024 * 1024, files: 1 } }),
  )
  async uploadImage(
    @UploadedFile() file: UploadedFileLike,
    @CurrentUser('id') userId: string,
    @Req() req: Request,
  ) {
    return {
      data: await this.images.replaceHomeBannerImage(
        file,
        this.actor(userId, req),
      ),
      message: 'Banner image updated',
    };
  }

  @Delete('home-banner/image')
  @RequirePermissions('cms:edit')
  @HttpCode(200)
  async removeImage(@CurrentUser('id') userId: string, @Req() req: Request) {
    return {
      data: await this.images.removeHomeBannerImage(this.actor(userId, req)),
      message: 'Banner image removed',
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
