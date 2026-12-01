/**
 * The permanent / current address pair (client, 01-12-2026), resolved for a
 * response.
 *
 * Page 13 asks for a permanent address and a current one, with a checkbox that
 * says they are the same. The columns store exactly that: while
 * `currentSameAsPermanent` is true the five `current*` columns are NULL, so
 * there is **one** address on file and editing it cannot leave a stale copy
 * behind.
 *
 * Which means every reader would otherwise have to know the rule. It is
 * applied here instead, once, and `decorateProfile` spreads the result — the
 * trainer app, the admin panel and any future surface all get a filled-in
 * `currentAddress` block and never reimplement the fallback.
 *
 * A pure function: no Prisma, no settings, no dates.
 */

/** The address columns this resolver reads. */
export interface AddressColumns {
  addressLine?: string | null;
  landmark?: string | null;
  city?: string | null;
  state?: string | null;
  pincode?: string | null;
  country?: string | null;
  currentSameAsPermanent?: boolean;
  currentAddressLine?: string | null;
  currentLandmark?: string | null;
  currentCity?: string | null;
  currentState?: string | null;
  currentPincode?: string | null;
}

export interface AddressBlock {
  addressLine: string | null;
  landmark: string | null;
  city: string | null;
  state: string | null;
  pincode: string | null;
}

export interface ResolvedAddresses {
  permanentAddress: AddressBlock;
  /** The permanent block itself while the checkbox is on. */
  currentAddress: AddressBlock;
  currentSameAsPermanent: boolean;
}

export function resolveAddresses(profile: AddressColumns): ResolvedAddresses {
  const permanentAddress: AddressBlock = {
    addressLine: profile.addressLine ?? null,
    landmark: profile.landmark ?? null,
    city: profile.city ?? null,
    state: profile.state ?? null,
    pincode: profile.pincode ?? null,
  };

  // Default true, matching the column default: a profile created before
  // 01-12-2026 has one address and it is both.
  const same = profile.currentSameAsPermanent ?? true;

  return {
    permanentAddress,
    currentSameAsPermanent: same,
    currentAddress: same
      ? permanentAddress
      : {
          addressLine: profile.currentAddressLine ?? null,
          landmark: profile.currentLandmark ?? null,
          city: profile.currentCity ?? null,
          state: profile.currentState ?? null,
          pincode: profile.currentPincode ?? null,
        },
  };
}

/**
 * Is the current address usable? Only asked when the checkbox is off — an
 * unticked box with nothing typed into it is the one state the pair must not
 * be saved in, and the app stars the same three fields.
 */
export function missingCurrentAddressFields(
  profile: AddressColumns,
): string[] {
  if (profile.currentSameAsPermanent ?? true) return [];

  const missing: string[] = [];
  if (!profile.currentAddressLine?.trim()) missing.push('currentAddressLine');
  if (!profile.currentCity?.trim()) missing.push('currentCity');
  if (!profile.currentState?.trim()) missing.push('currentState');
  return missing;
}
