import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';

/**
 * A link the banner's buttons may point at: a path on this site
 * (`/find-a-trainer`), an in-page anchor (`#categories`) or an absolute
 * `http(s)` address.
 *
 * Deliberately not `@IsUrl()` — the two buttons in the approved design are
 * both internal, and `IsUrl` rejects `/find-a-trainer`. The leading character
 * is the whole check: it is what stops `javascript:` reaching an `href` the
 * website renders.
 */
const HREF = /^(\/[^\s]*|#[^\s]*|https?:\/\/[^\s]+)$/;

const HREF_MESSAGE =
  'Link must start with / for a page on this site, # for a section of the ' +
  'home page, or https:// for another website';

/** Trims, and turns an empty box into null rather than an empty string. */
const EmptyToNull = Transform(({ value }: { value: unknown }) => {
  if (typeof value !== 'string') return value;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
});

const Trimmed = Transform(({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value,
);

/**
 * The whole banner in one body. **A replace, not a patch** — the screen is a
 * single form with a Save button, so an omitted optional field means the
 * administrator cleared it, and silently keeping the old value would make the
 * form lie about what is published.
 *
 * The image is not here: it arrives on its own multipart route, because a
 * 5 MB file has no business riding along with every text edit.
 */
export class UpdateHomeBannerDto {
  @IsString({ message: 'Sub title is required' })
  @Trimmed
  @MinLength(2, { message: 'Sub title is required' })
  @MaxLength(60, { message: 'Sub title cannot exceed 60 characters' })
  subTitle!: string;

  @IsString({ message: 'Main title line 1 is required' })
  @Trimmed
  @MinLength(2, { message: 'Main title line 1 is required' })
  @MaxLength(40, { message: 'Main title line 1 cannot exceed 40 characters' })
  titleLine1!: string;

  @IsOptional()
  @EmptyToNull
  @IsString()
  @MaxLength(40, { message: 'Main title line 2 cannot exceed 40 characters' })
  titleLine2?: string | null;

  @IsOptional()
  @EmptyToNull
  @IsString()
  @MaxLength(40, { message: 'Highlight line cannot exceed 40 characters' })
  titleHighlight?: string | null;

  @IsString({ message: 'Description is required' })
  @Trimmed
  @MinLength(10, { message: 'Description is required' })
  @MaxLength(300, { message: 'Description cannot exceed 300 characters' })
  description!: string;

  @IsString({ message: 'Button 1 label is required' })
  @Trimmed
  @MinLength(2, { message: 'Button 1 label is required' })
  @MaxLength(40, { message: 'Button 1 label cannot exceed 40 characters' })
  primaryLabel!: string;

  @IsString({ message: 'Button 1 link is required' })
  @Trimmed
  @MaxLength(200)
  @Matches(HREF, { message: `Button 1 link is invalid. ${HREF_MESSAGE}` })
  primaryHref!: string;

  @IsOptional()
  @EmptyToNull
  @IsString()
  @MaxLength(40, { message: 'Button 2 label cannot exceed 40 characters' })
  secondaryLabel?: string | null;

  @IsOptional()
  @EmptyToNull
  @IsString()
  @MaxLength(200)
  @Matches(HREF, { message: `Button 2 link is invalid. ${HREF_MESSAGE}` })
  secondaryHref?: string | null;

  @IsOptional()
  @EmptyToNull
  @IsString()
  @MaxLength(120, { message: 'Review text cannot exceed 120 characters' })
  reviewText?: string | null;

  @IsInt({ message: 'Review stars must be a whole number from 1 to 5' })
  @Min(1, { message: 'Review stars must be a whole number from 1 to 5' })
  @Max(5, { message: 'Review stars must be a whole number from 1 to 5' })
  reviewStars!: number;

  @IsOptional()
  @EmptyToNull
  @IsString()
  @MaxLength(60, { message: 'Right side sub title cannot exceed 60 characters' })
  sideSubTitle?: string | null;

  @IsOptional()
  @EmptyToNull
  @IsString()
  @MaxLength(40, { message: 'Right side title line 1 cannot exceed 40 characters' })
  sideTitleLine1?: string | null;

  @IsOptional()
  @EmptyToNull
  @IsString()
  @MaxLength(40, { message: 'Right side title line 2 cannot exceed 40 characters' })
  sideTitleLine2?: string | null;

  @IsOptional()
  @EmptyToNull
  @IsString()
  @MaxLength(160, { message: 'Right side description cannot exceed 160 characters' })
  sideDescription?: string | null;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}
