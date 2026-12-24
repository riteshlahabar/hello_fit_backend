import { Transform } from 'class-transformer';
import { InstructorContactDto } from './instructor-contact.dto';
import { ddMmYyyyToIsoDate } from '../../../common/dates/format';
import { IsNotFutureDate } from '../../../common/validation/birth-date';
import {
  ArrayMaxSize,
  ArrayUnique,
  IsArray,
  IsEmail,
  IsEnum,
  IsISO8601,
  IsInt,
  IsLatitude,
  IsLongitude,
  IsOptional,
  IsString,
  Length,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { DocumentType, Gender } from '../../../generated/prisma/enums';

/**
 * Starts an application. Deliberately minimal — the long professional profile
 * is a PATCH afterwards, so an applicant who abandons the form halfway is still
 * in the pipeline and can be followed up, rather than vanishing.
 */
export class ApplyAsInstructorDto {
  @IsString()
  @Length(2, 120)
  name!: string;

  @IsOptional()
  @IsEnum(Gender)
  gender?: Gender;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(60)
  experienceYears?: number;
}

/**
 * The professional profile. All optional (PATCH), but `canSubmitForReview`
 * refuses until name, bio, languages, specialisations and the home base are
 * all filled.
 *
 * Ops-owned fields are **not** here on purpose: branch, daily cap and status
 * are set by admin, and a teacher who could raise their own daily cap would
 * quietly break scheduling. The break between sessions is the teacher's own,
 * but it is saved with their calendar (`app/instructor/availability`).
 */
export class UpdateInstructorProfileDto extends InstructorContactDto {
  @IsOptional()
  @IsString()
  @Length(2, 120)
  name?: string;

  @IsOptional()
  @IsEnum(Gender)
  gender?: Gender;

  /**
   * Calendar date, `dd-mm-yyyy` (hard rule 4). ISO is still accepted while the
   * four surfaces catch up — `ddMmYyyyToIsoDate` normalises the new format and
   * passes the old one through. Stored on a `@db.Date` column either way.
   */
  @IsOptional()
  @Transform(({ value }) => ddMmYyyyToIsoDate(value))
  @IsISO8601({ strict: true })
  @IsNotFutureDate()
  dob?: string;

  /** Shown on the public teacher profile the customer reads before booking. */
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  bio?: string;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(60)
  experienceYears?: number;

  /**
   * Which of the four experience options the trainer picked on page 16
   * (client, 02-12-2026) — one radio, carrying its own mandatory certificates
   * and its own commission. Holds an option `key` from
   * `settings.experience.options`. The list is a setting, so the value is
   * checked against it at request time by `experience-option.rules.ts` rather
   * than frozen into an `@IsIn` here.
   */
  @IsOptional()
  @IsString()
  @Length(2, 40)
  experienceOption?: string;

  /** Language codes. Feeds the language half of the preference-match score. */
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  @ArrayUnique()
  @ArrayMaxSize(10)
  @Length(2, 20, { each: true })
  languages?: string[];

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  @ArrayUnique()
  @ArrayMaxSize(20)
  @Length(2, 60, { each: true })
  specialisations?: string[];

  /**
   * Home base the travel radius and the distance score are measured from.
   * Both halves or neither — a half-set coordinate would score as (0, lng).
   */
  @IsOptional()
  @IsLatitude()
  homeBaseLat?: number;

  @IsOptional()
  @IsLongitude()
  homeBaseLng?: number;

  /**
   * How far the teacher is willing to travel, measured from their base
   * service area. A request, not a guarantee: admin caps it, and
   * `maxDistanceKm` in settings still applies.
   *
   * 5 to 30 km — the range of page 18's slider (client, 03-12-2026). It was
   * 1 to 100: a 1 km radius makes a provider effectively unbookable, and the
   * slider could never produce either end.
   */
  @IsOptional()
  @IsInt()
  @Min(5)
  @Max(30)
  travelRadiusKm?: number;
}
