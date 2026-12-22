import { randomUUID } from 'node:crypto';
import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ErrorCode } from '../../common/errors/error-codes';
import {
  parseCalendarDate,
  todayCalendar,
} from '../../common/dates/calendar';
import { formatDate } from '../../common/dates/format';
import { PrismaService } from '../../prisma/prisma.service';
import { SettingsService } from '../settings/settings.service';
import type { CreateRangeDto } from './dto/availability.dto';
import { requireApproved } from './instructor-gate';
import { rangeErrors, type RangeInput } from './range.validator';
import { RULE_SELECT, buildRangeRows, weekdaysOccur } from './range-rows';
import { sessionGapError } from './session-gap';
import { toRangeViews, type RangeView, type RuleRow } from './availability.view';

export interface SavedRange {
  rangeId: string;
  rowCount: number;
  range: RangeView;
}

/**
 * Page 67's writes. The trainer saves a **range** — From date, To date,
 * weekdays, time slots — and that becomes `weekdays x slots` rows sharing one
 * `rangeId`.
 *
 * **Ranges add up; a save never replaces an earlier one** (client,
 * 02-12-2026). So this is add-and-delete, not the upsert the bank account
 * uses: two ranges may cover the same Monday and the customer then sees both
 * windows. `rangeId` is what lets one be removed without touching the other.
 */
@Injectable()
export class AvailabilityRangeService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly settings: SettingsService,
  ) {}

  /** One save. Approved trainers only. */
  async createRange(
    userId: string,
    dto: CreateRangeDto,
  ): Promise<SavedRange> {
    const instructorId = await requireApproved(this.prisma, userId);

    const fromDate = parseCalendarDate(dto.fromDate);
    const toDate = parseCalendarDate(dto.toDate);
    const slots = dto.slots.map((slot) => ({
      startMinute: slot.startMinute,
      endMinute: slot.endMinute,
    }));

    const gap = dto.sessionGapMin ?? null;
    this.assertValid({ fromDate, toDate, weekdays: dto.weekdays, slots }, gap);

    const rangeId = randomUUID();

    // One press, one save: the hours and the break land together or not at all.
    await this.prisma.$transaction([
      this.prisma.availabilityRule.createMany({
        data: buildRangeRows({
          instructorId,
          rangeId,
          weekdays: dto.weekdays,
          slots,
          fromDate,
          toDate,
        }),
      }),
      ...(gap === null
        ? []
        : [
            this.prisma.instructorProfile.update({
              where: { id: instructorId },
              data: { sessionGapMin: gap },
              select: { id: true },
            }),
          ]),
    ]);

    const rows = (await this.prisma.availabilityRule.findMany({
      where: { instructorId, rangeId, deletedAt: null },
      select: RULE_SELECT,
    })) as RuleRow[];

    return { rangeId, rowCount: rows.length, range: toRangeViews(rows)[0] };
  }

  /**
   * Drops one range whole. **Soft**-deleted: `findSlots` already filters
   * `deletedAt: null`, and a hard delete would erase why a session that is
   * already booked was ever offered.
   */
  async deleteRange(userId: string, rangeId: string): Promise<void> {
    const instructorId = await requireApproved(this.prisma, userId);

    // Scoped by instructorId, so a guessed rangeId cannot touch anyone else's.
    const result = await this.prisma.availabilityRule.updateMany({
      where: { instructorId, rangeId, deletedAt: null },
      data: { deletedAt: new Date(), isActive: false },
    });

    if (result.count === 0) {
      throw new NotFoundException({
        code: ErrorCode.NOT_FOUND,
        message: 'No such availability range',
      });
    }
  }

  /** Removes one blocked date. Overrides carry no history, so a real delete. */
  async deleteOverride(userId: string, id: string): Promise<void> {
    const instructorId = await requireApproved(this.prisma, userId);

    const result = await this.prisma.availabilityOverride.deleteMany({
      where: { id, instructorId },
    });

    if (result.count === 0) {
      throw new NotFoundException({
        code: ErrorCode.NOT_FOUND,
        message: 'No such blocked date',
      });
    }
  }

  private assertValid(input: RangeInput, gap: number | null): void {
    const policy = this.settings.get('scheduling');
    const gapError = gap === null ? null : sessionGapError(gap, policy);
    const errors = [
      ...rangeErrors(input, policy, todayCalendar()),
      ...(gapError ? [gapError] : []),
    ];

    if (errors.length > 0) {
      throw new BadRequestException({
        code: ErrorCode.VALIDATION_FAILED,
        // Joined for the envelope's single `message`; `details.errors` keeps
        // them separate so page 67 can show one per field.
        message: errors.join('\n'),
        details: { errors },
      });
    }

    if (!weekdaysOccur(input.fromDate, input.toDate, input.weekdays)) {
      throw new BadRequestException({
        code: ErrorCode.VALIDATION_FAILED,
        message:
          'None of the chosen days fall between ' +
          `${formatDate(input.fromDate)} and ${formatDate(input.toDate)}`,
      });
    }
  }
}
