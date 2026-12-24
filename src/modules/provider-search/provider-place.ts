import type { Prisma } from '../../generated/prisma/client';

export interface PlaceFilter {
  areaId?: string;
  cityId?: string;
  /** The city's name, for areas Google knows and our own list does not. */
  cityName?: string | null;
}

/**
 * Who serves a place. Null when no place was asked for.
 *
 * A trainer's areas are held in two tables. `instructor_service_areas` joins
 * our own area list and is what older rows have. Since 03-12-2026 the trainer
 * app saves what the trainer picked from Google in
 * `instructor_service_locations`, and nothing copies that to the first table,
 * so a filter on the first alone finds none of the newer trainers.
 *
 * A Google row carries a link to our list when one was found. Without a link
 * it can still answer for its city, by name; it cannot answer for an area.
 */
export function servesPlace({
  areaId,
  cityId,
  cityName,
}: PlaceFilter): Prisma.InstructorProfileWhereInput | null {
  if (!areaId && !cityId) return null;

  const area: Prisma.ServiceAreaWhereInput = {
    isActive: true,
    deletedAt: null,
    ...(areaId ? { id: areaId } : {}),
    ...(cityId ? { cityId } : {}),
  };

  return {
    OR: [
      { instructorServiceAreas: { some: { area } } },
      { serviceLocations: { some: { deletedAt: null, masterArea: area } } },
      ...(cityName && !areaId
        ? [
            {
              serviceLocations: {
                some: {
                  deletedAt: null,
                  areaId: null,
                  city: { equals: cityName, mode: 'insensitive' as const },
                },
              },
            },
          ]
        : []),
    ],
  };
}
