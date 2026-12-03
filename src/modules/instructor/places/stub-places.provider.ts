import { Injectable, Logger } from '@nestjs/common';
import type { PlaceDetail, PlaceSuggestion, PlacesProvider } from './places.provider';

/**
 * What is bound while `GOOGLE_PLACES_API_KEY` is empty — the client is
 * supplying the key later (03-12-2026).
 *
 * It answers truthfully rather than pretending: an empty suggestion list, and
 * `configured: false` so the controller can tell the app to show "Address
 * search is not configured yet" instead of "No results found". The same
 * pattern the storage and notification modules already use for their
 * stand-ins — a silent fake is how a broken integration survives a week
 * unnoticed (`state/backend-conventions.md`).
 *
 * In development it accepts a hand-typed `placeId` of the form
 * `manual:<address>` so page 18 can be walked end to end without a key. The
 * coordinate is Pune's centre, flagged in the log, and the row it writes is
 * indistinguishable in shape from a real one — only its `placeId` gives it
 * away, which is what makes it safe to delete later.
 */
@Injectable()
export class StubPlacesProvider implements PlacesProvider {
  private readonly log = new Logger(StubPlacesProvider.name);

  readonly configured = false;

  private static readonly MANUAL = 'manual:';

  /** Pune, Shivajinagar — only ever used by a `manual:` id. */
  private static readonly FALLBACK = { lat: 18.5308, lng: 73.8475 };

  suggest(query: string): Promise<PlaceSuggestion[]> {
    this.log.warn(
      `Places search ignored ("${query}"): GOOGLE_PLACES_API_KEY is not set`,
    );
    return Promise.resolve([]);
  }

  detail(placeId: string): Promise<PlaceDetail | null> {
    if (!placeId.startsWith(StubPlacesProvider.MANUAL)) {
      return Promise.resolve(null);
    }

    const typed = placeId.slice(StubPlacesProvider.MANUAL.length).trim();
    if (!typed) return Promise.resolve(null);

    this.log.warn(`Saving a manually typed area, no key: "${typed}"`);

    // "Kothrud, Pune, Maharashtra 411038" -> the four columns, best effort.
    const parts = typed.split(',').map((p) => p.trim()).filter(Boolean);
    // The LAST six-digit group: an Indian address ends on its PIN, and a house
    // or block number earlier in the line is the same shape.
    const pins = typed.match(/\b\d{6}\b/g);
    const pin = pins ? pins[pins.length - 1] : null;

    return Promise.resolve({
      placeId,
      formattedAddress: typed,
      area: parts[0] ?? typed,
      city: parts[1] ?? null,
      state: parts[2]?.replace(/\s*\d{6}\s*/, '').trim() || null,
      pincode: pin,
      ...StubPlacesProvider.FALLBACK,
    });
  }
}
