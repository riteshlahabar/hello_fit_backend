import { formatDateTime } from '../../common/dates/format';

/**
 * What page 18 renders for one saved area. Pure, so the shape is testable
 * without a database (`instructor-view.ts` does the same for the profile).
 */
export interface ServiceLocationView {
  id: string;
  placeId: string;
  /** The whole line the row shows, PIN included when Google returned one. */
  formattedAddress: string;
  area: string | null;
  city: string | null;
  state: string | null;
  pincode: string | null;
  lat: number;
  lng: number;
  /** The one the travel radius is measured from — carries the `BASE` pill. */
  isBase: boolean;
  /**
   * False when the picked area has no row in the admin's `ServiceArea` master,
   * which is when customer search cannot surface this provider for it. The app
   * shows a quiet "pending admin approval" note, not an error — the provider
   * did nothing wrong (`state/open-points.md`).
   */
  searchable: boolean;
  /** `dd-mm-yyyy HH:mm:ss`, Asia/Kolkata — hard rule 4. */
  addedAt: string;
}

/** The columns `view` needs — a slice of the Prisma row, so tests can fake it. */
export interface ServiceLocationRow {
  id: string;
  placeId: string;
  formattedAddress: string;
  area: string | null;
  city: string | null;
  state: string | null;
  pincode: string | null;
  lat: { toString(): string };
  lng: { toString(): string };
  isBase: boolean;
  areaId: string | null;
  createdAt: Date;
}

export function toServiceLocationView(
  row: ServiceLocationRow,
): ServiceLocationView {
  return {
    id: row.id,
    placeId: row.placeId,
    formattedAddress: row.formattedAddress,
    area: row.area,
    city: row.city,
    state: row.state,
    pincode: row.pincode,
    // Prisma hands back a Decimal; the app wants a number it can put on a map.
    lat: Number(row.lat.toString()),
    lng: Number(row.lng.toString()),
    isBase: row.isBase,
    searchable: row.areaId !== null,
    addedAt: formatDateTime(row.createdAt),
  };
}
