import { BadRequestException, Injectable } from '@nestjs/common';
import { addCalendarDays, todayCalendar } from '../../common/dates/calendar';
import { formatClock } from '../../common/dates/clock';
import { formatDate } from '../../common/dates/format';
import { ErrorCode } from '../../common/errors/error-codes';
import type { Prisma } from '../../generated/prisma/client';
import { assertBookableDate } from '../availability/bookable-date';
import {
  startsForAllDays,
  toSlotOptions,
  type SlotOption,
} from '../availability/slot-days';
import { SlotDaysService } from '../availability/slot-days.service';
import { SettingsService } from '../settings/settings.service';
import { sessionDays, type PackageShape } from './package-days';
import { PricingResolver } from './pricing.resolver';

export interface PackageSlotsQuery {
  serviceId: string;
  addressId: string;
  instructorId?: string;
  packageId?: string;
}

/**
 * What the customer may pick (client, 15-12-2026): only dates and times on
 * which the trainer published availability for **every** session of the
 * package. Anything else is greyed out on the calendar and refused here.
 */
@Injectable()
export class PackageSlotsService {
  constructor(
    private readonly days: SlotDaysService,
    private readonly pricing: PricingResolver,
    private readonly settings: SettingsService,
  ) {}

  /** The start times of one day — `GET /slots`. */
  async slots(query: PackageSlotsQuery, date: Date): Promise<SlotOption[]> {
    assertBookableDate(date, this.maxAdvanceDays);
    const planned = plan(date, await this.packageOf(query));
    if (planned.length === 0) return [];

    const teachers = await this.days.load({
      ...query,
      from: date,
      to: planned[planned.length - 1],
    });

    return toSlotOptions(teachers.map((t) => startsForAllDays(t, planned)));
  }

  /** The days that have at least one such time — `GET /slots/dates`. */
  async openDates(query: PackageSlotsQuery) {
    const pkg = await this.packageOf(query);
    const from = todayCalendar();
    const plans = Array.from({ length: this.maxAdvanceDays + 1 }, (_, i) =>
      plan(addCalendarDays(from, i), pkg),
    ).filter((days) => days.length > 0);
    const to = addCalendarDays(from, this.maxAdvanceDays);
    const last = plans.at(-1)?.at(-1) ?? to;

    const teachers = await this.days.load({ ...query, from, to: last });

    return {
      from: formatDate(from),
      to: formatDate(to),
      dates: plans
        .filter((days) =>
          teachers.some((t) => startsForAllDays(t, days).length > 0),
        )
        .map((days) => formatDate(days[0])),
    };
  }

  /** The booking's own check: every session inside published availability. */
  async assertAvailable(
    tx: Prisma.TransactionClient,
    query: PackageSlotsQuery,
    sessions: Array<{ date: Date; fromMinute: number }>,
  ): Promise<void> {
    const [teacher] = await this.days.load(
      {
        ...query,
        from: sessions[0].date,
        to: sessions[sessions.length - 1].date,
        ignoreLeadTime: true,
      },
      tx,
    );

    const missing = sessions.find(
      ({ date, fromMinute }) =>
        !teacher?.(date).some((slot) => slot.fromMinute === fromMinute),
    );
    if (!missing) return;

    throw new BadRequestException({
      code: ErrorCode.VALIDATION_FAILED,
      message:
        `This trainer is not available on ${formatDate(missing.date)} at ` +
        `${formatClock(missing.fromMinute)}. Please choose another date, package or trainer.`,
    });
  }

  private get maxAdvanceDays(): number {
    return this.settings.get('scheduling').maxAdvanceDays;
  }

  private async packageOf(query: PackageSlotsQuery): Promise<PackageShape | null> {
    if (!query.packageId) return null;
    const { serviceId, packageId } = query;
    return (await this.pricing.resolve({ serviceId, packageId })).pkg;
  }
}

/** Empty when the package does not run on `first`'s weekday. */
function plan(first: Date, pkg: PackageShape | null): Date[] {
  const days = sessionDays(first, pkg);
  return days[0]?.getTime() === first.getTime() ? days : [];
}
