import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';

/** Every field optional; `isActive` moves through the status route instead. */
export class UpdatePackageDto {
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(160)
  name?: string;

  /** Empty string clears the symbol; absent leaves it alone. */
  @IsOptional()
  @IsString()
  @MaxLength(16)
  icon?: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(365)
  sessionCount?: number;

  /** People attending each session (client, 18 Nov 2026). */
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(200)
  persons?: number;

  /**
   * Replaces the whole list of services this package is sold on. Absent
   * leaves the links alone; **an empty array is refused** — one service is
   * compulsory (client, 19 Nov 2026), so unselling a package everywhere is
   * what deactivating it is for.
   */
  @IsOptional()
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(200)
  @ArrayUnique()
  @IsUUID('4', { each: true })
  serviceIds?: string[];

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(730)
  validityDays?: number;

  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(-100)
  @Max(999)
  percentAdjust?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(365)
  freeSessionCount?: number;

  @IsOptional()
  @IsArray()
  @ArrayUnique()
  @ArrayMaxSize(7)
  @IsInt({ each: true })
  @Min(0, { each: true })
  @Max(6, { each: true })
  allowedWeekdays?: number[];

  @IsOptional()
  @IsBoolean()
  fixedInstructorAllowed?: boolean;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(999)
  sortOrder?: number;
}
