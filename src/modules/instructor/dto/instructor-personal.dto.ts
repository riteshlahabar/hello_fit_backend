import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsIn,
  IsOptional,
  IsString,
  Length,
  Matches,
  MaxLength,
} from 'class-validator';

/**
 * The current address and the emergency contact — the two groups page 13 grew
 * on 01-12-2026 (client).
 *
 * `InstructorContactDto` extends this rather than holding the fields itself,
 * so neither DTO file passes 200 lines. Every field is optional for the same
 * reason as the rest of the wizard: a step saves what it asked for and an
 * absent key must leave the column alone.
 */

/** Page 13's relation dropdown. Closed list, so ops reads one of six values. */
export const EMERGENCY_RELATIONS = [
  'SPOUSE',
  'PARENT',
  'SIBLING',
  'CHILD',
  'FRIEND',
  'OTHER',
] as const;

export class InstructorPersonalDto {
  /**
   * The checkbox. True means the current address *is* the permanent one and
   * the five columns below stay NULL — see `profile-address.ts`, which
   * resolves the pair on the way out.
   */
  @IsOptional()
  @IsBoolean()
  @Transform(({ value }) =>
    // Multipart and query strings arrive as text; a JSON PATCH already has
    // the boolean. Anything else is left for @IsBoolean to reject.
    value === 'true' ? true : value === 'false' ? false : value,
  )
  currentSameAsPermanent?: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(400)
  currentAddressLine?: string;

  @IsOptional()
  @IsString()
  @MaxLength(160)
  currentLandmark?: string;

  @IsOptional()
  @IsString()
  @Length(2, 120)
  currentCity?: string;

  @IsOptional()
  @IsString()
  @Length(2, 120)
  currentState?: string;

  /** Same six-digit rule the rest of the platform uses. */
  @IsOptional()
  @Matches(/^\d{6}$/, { message: 'currentPincode must be exactly 6 digits' })
  currentPincode?: string;

  @IsOptional()
  @IsString()
  @Length(2, 120)
  emergencyContactName?: string;

  @IsOptional()
  @IsIn(EMERGENCY_RELATIONS as unknown as string[], {
    message: `emergencyContactRelation must be one of: ${EMERGENCY_RELATIONS.join(', ')}`,
  })
  emergencyContactRelation?: string;

  /**
   * Ten digits starting 6-9, the platform's mobile rule. Whether it may equal
   * the trainer's own login number is a rule, not a shape, so that check lives
   * in `InstructorProfileService.updateOwnProfile` where the user record is in hand.
   */
  @IsOptional()
  @Matches(/^[6-9]\d{9}$/, {
    message: 'emergencyContactMobile must be a 10-digit mobile number',
  })
  emergencyContactMobile?: string;
}
