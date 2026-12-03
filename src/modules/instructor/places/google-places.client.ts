import { Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ErrorCode } from '../../../common/errors/error-codes';
import { toPlaceAddress, type GoogleAddressComponent } from './place-components';
import type { PlaceDetail, PlaceSuggestion, PlacesProvider } from './places.provider';

const AUTOCOMPLETE_URL = 'https://places.googleapis.com/v1/places:autocomplete';
const DETAILS_URL = 'https://places.googleapis.com/v1/places';

/** Only these fields are asked for — Places bills by the field mask. */
const DETAIL_FIELDS = "id,formattedAddress,addressComponents,location";

/** The autocomplete mask — anything wider is billed at a higher SKU. */
const SUGGEST_FIELDS = "suggestions.placePrediction";

/** India only. The whole product is India-only, so a Bali suggestion is noise. */
const REGION = 'in';

/**
 * Places API (New) over `fetch`, the way `FcmPushSender` and
 * `RazorpayGateway` already talk to their vendors — no SDK, no axios.
 *
 * Bound in place of `StubPlacesProvider` only when `GOOGLE_PLACES_API_KEY` is
 * set, so nothing here has to defend against a missing key.
 */
@Injectable()
export class GooglePlacesClient implements PlacesProvider {
  private readonly log = new Logger(GooglePlacesClient.name);
  private readonly key: string;

  constructor(config: ConfigService) {
    this.key = config.get<string>('GOOGLE_PLACES_API_KEY') ?? '';
  }

  readonly configured = true;

  /**
   * `sessionToken` groups a typing burst into one billed session — the app
   * sends the same token for every keystroke and a fresh one after a pick.
   */
  async suggest(query: string, sessionToken?: string): Promise<PlaceSuggestion[]> {
    const body = {
      input: query,
      regionCode: REGION.toUpperCase(),
      includedRegionCodes: [REGION],
      ...(sessionToken ? { sessionToken } : {}),
    };

    const json = await this.post<AutocompleteResponse>(
      AUTOCOMPLETE_URL,
      body,
      SUGGEST_FIELDS,
    );

    return (json.suggestions ?? [])
      .map((s) => s.placePrediction)
      .filter((p): p is PlacePrediction => Boolean(p?.placeId))
      .map((p) => ({
        placeId: p.placeId,
        // Google's own two lines: the place name, then the rest of the address.
        primary: p.structuredFormat?.mainText?.text ?? p.text?.text ?? '',
        secondary: p.structuredFormat?.secondaryText?.text ?? '',
        formattedAddress: p.text?.text ?? '',
      }));
  }

  /**
   * The authoritative record for a `placeId`. Called on save so a tampered
   * payload cannot store an address Google never returned.
   */
  async detail(placeId: string, sessionToken?: string): Promise<PlaceDetail | null> {
    const url = new URL(`${DETAILS_URL}/${encodeURIComponent(placeId)}`);
    url.searchParams.set('regionCode', REGION);
    if (sessionToken) url.searchParams.set('sessionToken', sessionToken);

    const json = await this.get<PlaceDetailsResponse>(url, DETAIL_FIELDS);
    if (!json?.location) return null;

    return {
      placeId: json.id ?? placeId,
      formattedAddress: json.formattedAddress ?? '',
      lat: json.location.latitude,
      lng: json.location.longitude,
      ...toPlaceAddress(json.addressComponents),
    };
  }

  private async post<T>(url: string, body: unknown, mask: string): Promise<T> {
    return this.send<T>(url, {
      method: "POST",
      headers: { ...this.headers(mask), "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
  }

  private async get<T>(url: URL, mask: string): Promise<T> {
    return this.send<T>(url.toString(), { headers: this.headers(mask) });
  }

  private headers(mask: string): Record<string, string> {
    return {
      "X-Goog-Api-Key": this.key,
      "X-Goog-FieldMask": mask,
    };
  }

  /**
   * One place to turn a Google failure into our envelope. The upstream body is
   * logged, never returned: it can name the key and the billing project.
   */
  private async send<T>(url: string, init: RequestInit): Promise<T> {
    let response: Response;
    try {
      response = await fetch(url, init);
    } catch (error) {
      this.log.error(`Places request failed: ${String(error)}`);
      throw GooglePlacesClient.unavailable();
    }

    const text = await response.text();
    if (!response.ok) {
      this.log.error(`Places ${response.status}: ${text.slice(0, 400)}`);
      throw GooglePlacesClient.unavailable();
    }

    return (text ? JSON.parse(text) : {}) as T;
  }

  private static unavailable(): ServiceUnavailableException {
    return new ServiceUnavailableException({
      code: ErrorCode.PLACES_UNAVAILABLE,
      message: 'Address search is unavailable right now. Try again shortly.',
    });
  }
}

// ----------------------------------------------- the slices of Google's JSON

interface PlacePrediction {
  placeId: string;
  text?: { text?: string };
  structuredFormat?: {
    mainText?: { text?: string };
    secondaryText?: { text?: string };
  };
}

interface AutocompleteResponse {
  suggestions?: { placePrediction?: PlacePrediction }[];
}

interface PlaceDetailsResponse {
  id?: string;
  formattedAddress?: string;
  addressComponents?: GoogleAddressComponent[];
  location?: { latitude: number; longitude: number };
}
