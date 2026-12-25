import { BadRequestException } from '@nestjs/common';
import { missingCurrentAddressFields } from './profile-address';
import { ErrorCode } from '../../common/errors/error-codes';
import type { AddressColumns } from './profile-address';
import type { UpdateInstructorProfileDto } from './dto/instructor.dto';

/**
 * The two rules page 13's new groups carry (client, 01-12-2026) — kept out of
 * `InstructorProfileService.updateOwnProfile`, which is already at its line budget
 * and should read as the write it performs rather than as guard clauses.
 *
 * Both are judged on the **state the write would leave behind**, not on the
 * patch: the wizard saves one step at a time, so a body that sends only
 * `currentSameAsPermanent: false` has to be checked against the columns
 * already on file.
 */

/** The profile columns these rules read, beyond the address pair. */
interface ProfileForRules extends AddressColumns {
  emergencyContactMobile?: string | null;
  user?: { mobile?: string | null } | null;
}

export function assertPersonalRules(
  profile: ProfileForRules,
  dto: UpdateInstructorProfileDto,
): void {
  assertCurrentAddress(profile, dto);
  assertEmergencyMobile(profile, dto);
}

/**
 * An unticked checkbox with nothing typed into it is the one state the pair
 * must not be stored in — the resolved view would return a current address of
 * all nulls and no surface could tell that from "not asked yet".
 */
function assertCurrentAddress(
  profile: ProfileForRules,
  dto: UpdateInstructorProfileDto,
): void {
  const next: AddressColumns = {
    currentSameAsPermanent:
      dto.currentSameAsPermanent ?? profile.currentSameAsPermanent ?? true,
    currentAddressLine: pick(dto.currentAddressLine, profile.currentAddressLine),
    currentCity: pick(dto.currentCity, profile.currentCity),
    currentState: pick(dto.currentState, profile.currentState),
  };

  const missing = missingCurrentAddressFields(next);
  if (missing.length === 0) return;

  throw new BadRequestException({
    code: ErrorCode.VALIDATION_FAILED,
    message:
      'Fill in your current address, or tick that it is the same as your permanent address',
    details: missing,
  });
}

/**
 * An emergency contact that rings the trainer's own handset is no contact at
 * all — the number exists so someone else can be reached about a session in a
 * stranger's home.
 */
function assertEmergencyMobile(
  profile: ProfileForRules,
  dto: UpdateInstructorProfileDto,
): void {
  const mobile = dto.emergencyContactMobile;
  if (mobile === undefined || mobile.trim() === '') return;

  const own = profile.user?.mobile ?? null;
  if (own && own.trim() === mobile.trim()) {
    throw new BadRequestException({
      code: ErrorCode.VALIDATION_FAILED,
      message: 'Your emergency contact must be a different number from yours',
      details: ['emergencyContactMobile'],
    });
  }
}

/** The value the write would leave: the patch's, or what is already stored. */
function pick(
  sent: string | undefined,
  stored: string | null | undefined,
): string | null {
  if (sent === undefined) return stored ?? null;
  return sent.trim() === '' ? null : sent.trim();
}
