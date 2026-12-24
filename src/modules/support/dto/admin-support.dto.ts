import {
  IsEnum,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  ValidateBy,
} from 'class-validator';
import { parseDdMmYyyy } from '../../../common/dates/format';
import type { TabularFormat } from '../../../common/tabular/tabular-format';
import {
  SupportMessageStatus,
  SupportTopic,
} from '../../../generated/prisma/enums';

const IsDay = () =>
  ValidateBy({
    name: 'isDay',
    validator: {
      validate: (value) =>
        typeof value === 'string' && parseDdMmYyyy(value) !== null,
      defaultMessage: (args) => `${args?.property} must be a date as dd-mm-yyyy`,
    },
  });

/** The filters of Admin -> Support Messages. The export takes the same ones. */
export class SupportFiltersDto {
  /** Message number, name, mobile, email, booking ID or words of the message. */
  @IsOptional()
  @IsString()
  @MaxLength(120)
  q?: string;

  @IsOptional()
  @IsEnum(SupportMessageStatus)
  status?: SupportMessageStatus;

  @IsOptional()
  @IsEnum(SupportTopic)
  topic?: SupportTopic;

  /** First and last day in India, both included. */
  @IsOptional()
  @IsDay()
  from?: string;

  @IsOptional()
  @IsDay()
  to?: string;
}

export class ListSupportMessagesQueryDto extends SupportFiltersDto {
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(1_000_000)
  page?: number = 1;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number = 20;
}

const FORMATS = ['csv', 'xlsx'] as const;

export class ExportSupportMessagesQueryDto extends SupportFiltersDto {
  @IsIn(FORMATS, { message: 'format must be csv or xlsx' })
  format!: Extract<TabularFormat, (typeof FORMATS)[number]>;
}

export class SetSupportStatusDto {
  @IsEnum(SupportMessageStatus, { message: 'status must be NEW or SOLVED' })
  status!: SupportMessageStatus;
}
