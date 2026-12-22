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
  AvailabilityQueryDto,
  CreateRangeDto,
  UpdateSessionGapDto,
} from './dto/availability.dto';
import { AvailabilityReadService } from './range.reader';
import { AvailabilityRangeService } from './range.service';
import { SessionGapService } from './session-gap.service';

/**
 * Trainer app page 67 — Availability Management (PDF §4.6 / US-P07).
 *
 * The provider's own hours, resolved from the token: no instructor id is
 * accepted on any path, which is what stops one trainer rewriting another's
 * schedule. The same rule as `/app/instructor/bank-account`.
 *
 * **Reads answer at any onboarding stage; writes need approval** — the screen
 * is reachable from the profile hub while the application is pending, and it
 * should draw its empty state rather than 403 (`instructor-gate.ts`).
 *
 * Every date here is `dd-mm-yyyy` in **and** out (hard rule 4).
 */
@Controller('app/instructor/availability')
@AllowAudience('app')
@Roles('INSTRUCTOR')
export class AvailabilityController {
  constructor(
    private readonly read: AvailabilityReadService,
    private readonly ranges: AvailabilityRangeService,
    private readonly gaps: SessionGapService,
  ) {}

  /** The month's saved ranges, its covered days and its blocked dates. */
  @Get()
  async month(
    @Query() query: AvailabilityQueryDto,
    @CurrentUser('id') userId: string,
  ) {
    const data = await this.read.listMonth(userId, query.month);

    return {
      data,
      meta: { rangeCount: data.ranges.length, month: data.month },
      message:
        data.ranges.length === 0
          ? 'No availability set yet — customers cannot book you until you add a range'
          : null,
    };
  }

  /** The break between sessions alone; the saved hours stay as they are. */
  @Patch()
  async saveGap(
    @Body() dto: UpdateSessionGapDto,
    @CurrentUser('id') userId: string,
  ) {
    return {
      data: await this.gaps.save(userId, dto.sessionGapMin),
      message: 'Break between sessions saved',
    };
  }

  /** One save: From date, To date, weekdays, slots. Adds, never replaces. */
  @Post('ranges')
  async create(
    @Body() dto: CreateRangeDto,
    @CurrentUser('id') userId: string,
  ) {
    const result = await this.ranges.createRange(userId, dto);

    return {
      data: result.range,
      meta: { rangeId: result.rangeId, rowCount: result.rowCount },
      message: 'Availability saved',
    };
  }

  @Delete('ranges/:rangeId')
  async remove(
    @Param('rangeId', ParseUUIDPipe) rangeId: string,
    @CurrentUser('id') userId: string,
  ) {
    await this.ranges.deleteRange(userId, rangeId);
    return { data: { rangeId }, message: 'Availability range removed' };
  }

  @Delete('overrides/:id')
  async removeOverride(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser('id') userId: string,
  ) {
    await this.ranges.deleteOverride(userId, id);
    return { data: { id }, message: 'Blocked date removed' };
  }
}
