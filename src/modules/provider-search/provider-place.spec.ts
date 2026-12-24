import { servesPlace } from './provider-place';

const AREA = '11111111-1111-4111-8111-111111111111';
const CITY = '22222222-2222-4222-8222-222222222222';

describe('servesPlace', () => {
  it('asks nothing when no place was chosen', () => {
    expect(servesPlace({})).toBeNull();
    expect(servesPlace({ cityName: 'Pune' })).toBeNull();
  });

  it('looks for an area in both tables', () => {
    const area = { isActive: true, deletedAt: null, id: AREA };
    expect(servesPlace({ areaId: AREA })).toEqual({
      OR: [
        { instructorServiceAreas: { some: { area } } },
        { serviceLocations: { some: { deletedAt: null, masterArea: area } } },
      ],
    });
  });

  it('keeps the area inside the city when both are sent', () => {
    const where = servesPlace({ areaId: AREA, cityId: CITY });
    expect(where?.OR?.[0]).toEqual({
      instructorServiceAreas: {
        some: { area: { isActive: true, deletedAt: null, id: AREA, cityId: CITY } },
      },
    });
  });

  it('also finds an unlinked Google area by the name of its city', () => {
    const where = servesPlace({ cityId: CITY, cityName: 'Pune' });
    expect(where?.OR).toHaveLength(3);
    expect(where?.OR?.[2]).toEqual({
      serviceLocations: {
        some: {
          deletedAt: null,
          areaId: null,
          city: { equals: 'Pune', mode: 'insensitive' },
        },
      },
    });
  });

  it('never lets the city name answer for one area', () => {
    expect(
      servesPlace({ areaId: AREA, cityId: CITY, cityName: 'Pune' })?.OR,
    ).toHaveLength(2);
  });

  it('ignores the name of a city that is not found', () => {
    expect(servesPlace({ cityId: CITY, cityName: null })?.OR).toHaveLength(2);
  });
});
