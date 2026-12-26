import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsEnum,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

/** Comma-separated query values — `?categoryId=a,b` — into an array. */
const csv = ({ value }: { value: unknown }): unknown => {
  if (typeof value !== 'string') return value;
  return value.split(',').map((part) => part.trim()).filter(Boolean);
};

export const PROVIDER_SORTS = ['rating', 'price', 'experience'] as const;
export type ProviderSort = (typeof PROVIDER_SORTS)[number];

/**
 * The Find a Trainer filters, one field per control in the supplied design —
 * PDF §5.5 "filter using agreed parameters, such as location, service
 * category, price and availability".
 *
 * Every one is optional: the page must render with no filters at all, and
 * §5.5's "handle no-result conditions" is about an empty result, not a refusal.
 */
export class SearchProvidersQueryDto {
  /** Sidebar "Fitness category" checkboxes. Multi-select, so OR within. */
  @IsOptional()
  @Transform(csv)
  @IsArray()
  @IsUUID('4', { each: true })
  categoryId?: string[];

  /**
   * One service, not a category — "which providers teach *this*" (client,
   * 21 Nov 2026). The website's booking flow starts at a package, which is
   * sold against a service, so by the time the customer reaches the trainer
   * list the service is already decided and only providers an administrator
   * approved for it may be offered.
   *
   * Narrower than `categoryId` and deliberately separate: a category holds
   * several services, and a provider approved for Hatha Yoga must not appear
   * for Power Yoga just because both sit under Yoga.
   */
  @IsOptional()
  @IsUUID()
  serviceId?: string;

  /** The `#city` dropdown at the top of the page. */
  @IsOptional()
  @IsUUID()
  cityId?: string;

  /** Narrower than a city — one service area. */
  @IsOptional()
  @IsUUID()
  areaId?: string;

  /**
   * Sidebar "Price per session", which reads "Up to ₹X" — so this is a
   * ceiling, matched against the service's `basePrice`. There is one rate per
   * service: providers stopped setting their own on 17 Nov 2026.
   */
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  @Max(1_000_000)
  maxPrice?: number;

  /** Sidebar "Minimum rating": Any / 4.0+ / 4.5+ / 4.8+. */
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  @Max(5)
  minRating?: number;

  /**
   * The questionnaire's restriction (client, 11-12-2026): the BEFORE_TRAINER
   * questions the customer answered "Yes", comma-separated. The server loads
   * them and shows only trainers whose experience option is in the
   * intersection of their allowed lists — `allowedExperienceFor`.
   */
  @IsOptional()
  @Transform(csv)
  @IsArray({ message: 'questionIds must be a comma-separated list' })
  @ArrayMaxSize(50, { message: 'questionIds may name at most 50 questions' })
  @IsUUID('all', { each: true, message: 'each questionIds value must be a valid id' })
  questionIds?: string[];

  /** Free text over name, skills and the services taught, capitals or not. */
  @IsOptional()
  @IsString()
  @MaxLength(120)
  q?: string;

  @IsOptional()
  @IsEnum(PROVIDER_SORTS)
  sort?: ProviderSort;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(48)
  limit?: number;
}
