/**
 * Google's `addressComponents` reduced to the four fields page 18 stores.
 *
 * Pure, so the mapping is unit-testable without a key or a network call —
 * which matters because this is the half most likely to be wrong: Google
 * returns the locality under a different type depending on how the place was
 * catalogued, and an Indian locality is as often `sublocality_level_1` as it
 * is `locality`.
 */

/** The shape Places API (New) returns for one component. */
export interface GoogleAddressComponent {
  longText?: string;
  shortText?: string;
  types?: string[];
}

export interface PlaceAddress {
  area: string | null;
  city: string | null;
  state: string | null;
  pincode: string | null;
}

/**
 * Candidate types per field, **most specific first**. The first type present
 * wins, so `sublocality_level_1` ("Kothrud") beats `locality` ("Pune") for the
 * area, while `locality` is what fills the city.
 */
const AREA_TYPES = [
  'sublocality_level_1',
  'sublocality',
  'neighborhood',
  'premise',
  'route',
] as const;

const CITY_TYPES = [
  'locality',
  'administrative_area_level_3',
  'administrative_area_level_2',
] as const;

const STATE_TYPES = ['administrative_area_level_1'] as const;

const PINCODE_TYPES = ['postal_code'] as const;

export function toPlaceAddress(
  components: GoogleAddressComponent[] | undefined,
): PlaceAddress {
  const list = components ?? [];

  return {
    area: pick(list, AREA_TYPES) ?? pick(list, CITY_TYPES),
    city: pick(list, CITY_TYPES),
    state: pick(list, STATE_TYPES),
    pincode: pick(list, PINCODE_TYPES),
  };
}

/** First component matching any of `types`, in the order `types` lists them. */
function pick(
  components: GoogleAddressComponent[],
  types: readonly string[],
): string | null {
  for (const type of types) {
    const hit = components.find((c) => c.types?.includes(type));
    const text = hit?.longText?.trim();
    if (text) return text;
  }
  return null;
}
