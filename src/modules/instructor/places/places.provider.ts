/**
 * The narrow seam between "a provider searches for an area" and Google.
 *
 * Two implementations: `GooglePlacesClient` when a key is configured, and
 * `StubPlacesProvider` when it is not. Everything above this interface — the
 * service, the controller, the Flutter screen — is identical either way, which
 * is the point: the screen can be built and walked before the client's key
 * arrives (03-12-2026), and swapping to a different geocoder later touches one
 * binding (`state/backend-conventions.md`, the D in SOLID).
 */

/** One row of the dropdown, as Google's two lines. */
export interface PlaceSuggestion {
  placeId: string;
  /** Bold first line — "Kothrud". */
  primary: string;
  /** Grey second line — "Pune, Maharashtra, India". */
  secondary: string;
  /** The whole line, used when the row is saved. */
  formattedAddress: string;
}

/** The authoritative record for one place, re-read on save. */
export interface PlaceDetail {
  placeId: string;
  formattedAddress: string;
  area: string | null;
  city: string | null;
  state: string | null;
  pincode: string | null;
  lat: number;
  lng: number;
}

export interface PlacesProvider {
  /** False when no key is configured — the controller says so in `meta`. */
  readonly configured: boolean;

  suggest(query: string, sessionToken?: string): Promise<PlaceSuggestion[]>;

  /** Null when Google does not know the id (or there is no key). */
  detail(placeId: string, sessionToken?: string): Promise<PlaceDetail | null>;
}

/** Injection token — the interface itself cannot be one at runtime. */
export const PLACES_PROVIDER = Symbol('PLACES_PROVIDER');
