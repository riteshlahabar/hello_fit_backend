import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import {
  AllowAudience,
  CurrentUser,
  Roles,
} from '../../common/decorators/auth.decorators';
import {
  AddServiceLocationDto,
  SuggestPlacesQueryDto,
} from './dto/instructor-service-location.dto';
import { InstructorServiceLocationService } from './instructor-service-location.service';

/**
 * The provider's service areas — trainer app page 18 (client, 03-12-2026).
 *
 * The search is a **server-side proxy** on purpose: the Google key stays on
 * this host, where it can be IP-restricted. A key shipped inside the APK is
 * extractable in minutes and the bill lands on us, so the apps never hold one.
 * It also means one key serves the trainer app, the customer app, the website
 * and admin as each needs it.
 */
@Controller('app/instructor')
@AllowAudience('app')
export class InstructorServiceLocationController {
  constructor(private readonly locations: InstructorServiceLocationService) {}

  /**
   * The dropdown. `meta.configured` is false while no key is set, which is how
   * the app tells "no matches" apart from "search is not switched on yet".
   */
  @Get('places/suggest')
  @Roles('INSTRUCTOR')
  async suggest(@Query() query: SuggestPlacesQueryDto) {
    const results = await this.locations.suggest(query.q, query.sessionToken);
    return {
      data: results,
      meta: {
        count: results.length,
        configured: this.locations.searchConfigured,
      },
    };
  }

  @Get('service-locations')
  @Roles('INSTRUCTOR')
  async listOwn(@CurrentUser('id') userId: string) {
    const rows = await this.locations.listOwn(userId);
    return { data: rows, meta: { count: rows.length } };
  }

  @Post('service-locations')
  @Roles('INSTRUCTOR')
  async addOwn(
    @CurrentUser('id') userId: string,
    @Body() dto: AddServiceLocationDto,
  ) {
    return {
      data: await this.locations.addOwn(userId, dto),
      message: 'Service area added',
    };
  }

  /** Returns the whole list, because moving the pill changes two rows. */
  @Patch('service-locations/:id/base')
  @Roles('INSTRUCTOR')
  async setBase(
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return {
      data: await this.locations.setBase(userId, id),
      message: 'Base area updated',
    };
  }

  @Delete('service-locations/:id')
  @Roles('INSTRUCTOR')
  async removeOwn(
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return {
      data: await this.locations.removeOwn(userId, id),
      message: 'Service area removed',
    };
  }
}
