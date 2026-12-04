import { Injectable } from '@nestjs/common';
import { calendarDaysBetween, todayCalendar } from '../../common/dates/calendar';
import { PrismaService } from '../../prisma/prisma.service';
import { RULE_SELECT } from './range-rows';
import { toRangeViews, type RangeView, type RuleRow } from './availability.view';

/** Where a range sits against today in Asia/Kolkata. */
export type RangeState = 'ACTIVE' | 'UPCOMING';

export interface AdminRangeView extends RangeView {
  state: RangeState;
}

export interface AdminAvailabilityView {
  /**
   * True when the trainer has ever saved a range, expired ones included. It is
   * what separates *"never published"* from *"everything they set has run
   * out"* — both show an empty list, and they are different conversations to
   * have with the provider.
   */
  everPublished: boolean;
  /** Current and upcoming only (client, 04-12-2026). Expired is not listed. */
  ranges: AdminRangeView[];
}

/**
 * The trainer's own availability, read for the **admin** Trainer View page
 * (client, 04-12-2026).
 *
 * Its own service rather than a branch in `AvailabilityReadService`: that one
 * resolves the caller from a JWT and answers one month for the trainer's own
 * page 67 calendar, while admin opens someone else's record by id and wants no
 * month at all. The grouping rule itself is **not** duplicated — both go
 * through `toRangeViews`, so what admin reads can never disagree with what the
 * provider sees on page 67.
 *
 * Read-only by design: the provider owns their hours, admin reviews them —
 * the same stance as the service-areas table beside it.
 */
@Injectable()
export class AdminAvailabilityReadService {
  constructor(private readonly prisma: PrismaService) {}

  async listForAdmin(instructorId: string): Promise<AdminAvailabilityView> {
    const today = todayCalendar();

    const [rows, everPublished] = await Promise.all([
      this.prisma.availabilityRule.findMany({
        where: {
          instructorId,
          isActive: true,
          deletedAt: null,
          // Expired is a range whose last day is behind us. An open-ended
          // `effectiveTo` (the pre-02-12-2026 rows) never expires.
          OR: [{ effectiveTo: null }, { effectiveTo: { gte: today } }],
        },
        select: RULE_SELECT,
        orderBy: [{ effectiveFrom: 'asc' }, { weekday: 'asc' }],
      }) as Promise<RuleRow[]>,
      this.prisma.availabilityRule.count({
        where: { instructorId, deletedAt: null },
      }),
    ]);

    // `toRangeViews` formats `effectiveFrom` to `dd-mm-yyyy`, so the state is
    // judged here, off the rows, while the real dates are still in hand.
    const startsAt = new Map(rows.map((row) => [row.rangeId, row.effectiveFrom]));

    return {
      everPublished: everPublished > 0,
      ranges: toRangeViews(rows).map((range) => ({
        ...range,
        state: stateOf(startsAt.get(range.rangeId), today),
      })),
    };
  }
}

function stateOf(startsAt: Date | undefined, today: Date): RangeState {
  if (!startsAt) return 'ACTIVE';
  return calendarDaysBetween(startsAt, today) >= 0 ? 'ACTIVE' : 'UPCOMING';
}
