import { Controller, Get } from '@nestjs/common';
import { Public } from '../../common/decorators/auth.decorators';
import { CmsService } from './cms.service';

/**
 * The website's read of its own editable content (PDF 6.11).
 *
 * `@Public()` because this is the home page of a marketplace: the banner is
 * the first thing an anonymous visitor sees, and it renders on the Next.js
 * server before any customer has signed in.
 */
@Controller('content')
export class CmsController {
  constructor(private readonly cms: CmsService) {}

  @Public()
  @Get('home-banner')
  async homeBanner() {
    return { data: await this.cms.getHomeBanner() };
  }
}
