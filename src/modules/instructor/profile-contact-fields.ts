import type { UpdateInstructorProfileDto } from './dto/instructor.dto';

/**
 * The address and professional-background columns added for the
 * trainer app's onboarding wizard (19 Nov 2026).
 *
 * Kept out of `InstructorProfileService.updateOwnProfile` so that method stays about
 * the rules — the home-base pair, the editable-stage check — rather than a
 * dozen more `...(x !== undefined && { x })` lines. `undefined` means "not
 * sent, leave it"; an empty string means "clear it", which is why the test is
 * on `undefined` and not on truthiness.
 */
const CONTACT_KEYS = [
  'addressLine',
  'landmark',
  'city',
  'state',
  'pincode',
  'country',
  'qualification',
  'institute',
  'clientsTrainedBand',
  'serviceLocality',
  // The current address and the emergency contact (client, 01-12-2026). Same
  // trim-to-null treatment, which is what lets the app clear the current
  // address by sending empty strings when the checkbox goes back on.
  'currentAddressLine',
  'currentLandmark',
  'currentCity',
  'currentState',
  'currentPincode',
  'emergencyContactName',
  'emergencyContactRelation',
  'emergencyContactMobile',
] as const satisfies readonly (keyof UpdateInstructorProfileDto)[];

type ContactKey = (typeof CONTACT_KEYS)[number];

type ContactData = Partial<Record<ContactKey, string | null>> & {
  currentSameAsPermanent?: boolean;
};

export function pickProfileContactFields(
  dto: UpdateInstructorProfileDto,
): ContactData {
  const data: ContactData = {};

  for (const key of CONTACT_KEYS) {
    const value = dto[key];
    if (value !== undefined) {
      // A trimmed-to-nothing field is a clear, not an empty string, so a
      // `WHERE city IS NOT NULL` search never matches a blank.
      data[key] = value.trim() === '' ? null : value.trim();
    }
  }

  // The one boolean in the group, so it cannot go through the trim loop.
  // Ticking the box also clears the five current columns: the resolved view
  // reads the permanent address from then on, and a leftover value would
  // reappear the moment the box came off again.
  if (dto.currentSameAsPermanent !== undefined) {
    data.currentSameAsPermanent = dto.currentSameAsPermanent;
    if (dto.currentSameAsPermanent) {
      data.currentAddressLine = null;
      data.currentLandmark = null;
      data.currentCity = null;
      data.currentState = null;
      data.currentPincode = null;
    }
  }

  return data;
}
