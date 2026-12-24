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
  Public,
  RequirePermissions,
} from '../../common/decorators/auth.decorators';
import { ExportReviewsQueryDto, SetHomeReviewDto } from './dto/home-review.dto';
import { ReviewExportService } from './review-export.service';
import { ReviewHomeService } from './review-home.service';

/** The website home page's customer reviews. Readable before signing in. */
@Controller('content')
export class HomeReviewController {
  constructor(private readonly home: ReviewHomeService) {}

  @Public()
  @Get('home-reviews')
  async list() {
    return { data: await this.home.publicReviews() };
  }
}

/** Customer Reviews in the admin panel: the home page checkbox and the export. */
@Controller('admin/reviews')
@AllowAudience('admin')
export class AdminHomeReviewController {
  constructor(
    private readonly home: ReviewHomeService,
    private readonly files: ReviewExportService,
  ) {}

  /** The file itself, not the JSON envelope: `@Res()` bypasses the interceptor. */
  @RequirePermissions('reviews:view', 'reviews:export')
  @Get('export')
  async export(@Query() query: ExportReviewsQueryDto, @Res() res: Response) {
    const file = await this.files.export(query);
    res.setHeader('Content-Type', file.contentType);
    res.setHeader('Content-Disposition', `attachment; filename="${file.filename}"`);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'no-store, private');
    res.send(file.buffer);
  }

  @RequirePermissions('reviews:approve')
  @Patch(':id/home-page')
  async setOnHomePage(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: SetHomeReviewDto,
    @CurrentUser('id') adminUserId: string,
    @Req() req: Request,
  ) {
    return {
      data: await this.home.setOnHomePage(id, dto, {
        adminUserId,
        ipAddress: req.ip,
        requestId: req.headers['x-request-id'] as string | undefined,
      }),
      message: dto.onHomePage
        ? 'Review is on the home page'
        : 'Review removed from the home page',
    };
  }
}
