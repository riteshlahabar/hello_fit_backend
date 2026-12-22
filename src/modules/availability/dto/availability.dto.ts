import { applyDecorators } from '@nestjs/common';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayNotEmpty,
  ArrayUnique,
  IsArray,
  IsISO8601,
  IsInt,
  IsOptional,
  Matches,
  Max,
  Min,
  ValidateNested,
} from 'class-validator';
import { ddMmYyyyToIsoDate } from '../../../common/dates/format';
import { MAX_SLOTS_PER_RANGE } from '../range.limits';

/** Minutes from midnight; 1440 is end-of-day, so an end may equal it. */
const MINUTE_MIN = 0;
const MINUTE_MAX = 24 * 60;

/**
 * The break in minutes, judged as it was sent: the global pipe's implicit
 * conversion would otherwise read `""` as 0 and save "no break". The least and
 * the most are `app_settings` policy — `session-gap.ts`.
 */
const SessionGapMinutes = () =>
  applyDecorators(
    Transform(({ obj, key }) => (obj as Record<string, unknown>)[key]),
    IsInt({
      message: 'Break between sessions must be a whole number of minutes',
    }),
  );

/** One time slot of the range — page 67's `[09:00] to [12:00]` row. */
export class SlotBandDto {
  @IsInt()
  @Min(MINUTE_MIN)
  @Max(MINUTE_MAX)
  startMinute!: number;

  @IsInt()
  @Min(MINUTE_MIN)
  @Max(MINUTE_MAX)
  endMinute!: number;
}

/**
 * One page-67 save: From date, To date, the weekdays inside it, the slots.
 *
 * Weekly, monthly and a single date are the same payload at different widths —
 * `toDate` is all that differs, and `toDate === fromDate` is one day (client,
 * 02-12-2026). The screen's `Weekly / Monthly / Custom` presets only fill
 * `toDate` in, so the API never needs to know which button was pressed.
 *
 * Dates arrive `dd-mm-yyyy` (hard rule 4). ISO still passes during the
 * rollout — `ddMmYyyyToIsoDate` leaves anything else untouched for the
 * validator to judge.
 */
export class CreateRangeDto {
  @Transform(({ value }) => ddMmYyyyToIsoDate(value))
  @IsISO8601({ strict: true })
  fromDate!: string;

  @Transform(({ value }) => ddMmYyyyToIsoDate(value))
  @IsISO8601({ strict: true })
  toDate!: string;

  /** 0 = Sunday to 6 = Saturday. At least one, or the range means nothing. */
  @IsArray()
  @ArrayNotEmpty()
  @ArrayUnique()
  @ArrayMaxSize(7)
  @IsInt({ each: true })
  @Min(0, { each: true })
  @Max(6, { each: true })
  @Type(() => Number)
  weekdays!: number[];

  /** Capped by [MAX_SLOTS_PER_RANGE] — see `range.limits.ts` for why. */
  @IsArray()
  @ArrayNotEmpty()
  @ArrayMaxSize(MAX_SLOTS_PER_RANGE)
  @ValidateNested({ each: true })
  @Type(() => SlotBandDto)
  slots!: SlotBandDto[];

  /** Break between sessions, saved with the range. Left out = unchanged. */
  @IsOptional()
  @SessionGapMinutes()
  sessionGapMin?: number;
}

/** The break alone, when the trainer's hours stay as they are. */
export class UpdateSessionGapDto {
  @SessionGapMinutes()
  sessionGapMin!: number;
}

/** `?month=mm-yyyy` — the month whose ranges and covered days to read back. */
export class AvailabilityQueryDto {
  @IsOptional()
  @Matches(/^(0[1-9]|1[0-2])-\d{4}$/, {
    message: 'month must be mm-yyyy',
  })
  month?: string;
}
