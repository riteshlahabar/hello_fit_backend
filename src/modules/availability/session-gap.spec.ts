import { addCalendarDays, todayCalendar } from '../../common/dates/calendar';
import { DEFAULT_SETTINGS } from '../settings/settings.defaults';
import { sessionGapError, sessionGapOf } from './session-gap';
import { computeSlots, clashesWithBuffer } from './slot.calculator';
import { teacherDays, type TeacherRows } from './slot-days';

const policy = DEFAULT_SETTINGS.scheduling;
const at = (hour: number, minute = 0): number => hour * 60 + minute;
const band = (startMinute: number, endMinute: number) => ({
  startMinute,
  endMinute,
});

const DAY = addCalendarDays(todayCalendar(), 3);
const NOON_TO_THREE = [band(at(12), at(15))];
const TOUCHING = [band(at(12), at(13)), band(at(13), at(14))];

describe('sessionGapOf', () => {
  it('gives a trainer who never chose the default of 15', () => {
    expect(sessionGapOf(null, policy)).toBe(15);
  });

  it('keeps a chosen 0 as 0', () => {
    expect(sessionGapOf(0, policy)).toBe(0);
  });

  it('keeps any other choice', () => {
    expect(sessionGapOf(45, policy)).toBe(45);
  });
});

describe('sessionGapError', () => {
  it('accepts the two ends of the range', () => {
    expect(sessionGapError(0, policy)).toBeNull();
    expect(sessionGapError(120, policy)).toBeNull();
  });

  it.each([-1, 121])('refuses %i by the name the trainer sees', (minutes) => {
    expect(sessionGapError(minutes, policy)).toBe(
      'Break between sessions must be between 0 and 120 minutes',
    );
  });
});

describe('computeSlots with a break', () => {
  const starts = (
    gap: number,
    availability = NOON_TO_THREE,
    busy: ReturnType<typeof band>[] = [],
    serviceDurationMin = 60,
  ) =>
    computeSlots(
      {
        date: DAY,
        now: new Date(),
        serviceDurationMin,
        availability,
        busy,
        sessionGapMin: gap,
        sessionsToday: busy.length,
        dailySessionCap: 8,
      },
      policy,
    ).map((slot) => slot.fromMinute);

  it('splits a long slot by the session plus the break', () => {
    expect(starts(15)).toEqual([at(12), at(13, 15)]);
  });

  it('splits by the session alone when the break is 0', () => {
    expect(starts(0)).toEqual([at(12), at(13), at(14)]);
  });

  it('offers a last start that ends exactly with the slot', () => {
    expect(starts(15, [band(at(12), at(14, 15))])).toEqual([
      at(12),
      at(13, 15),
    ]);
    expect(starts(15, [band(at(12), at(14, 14))])).toEqual([at(12)]);
  });

  it('keeps every start of a split slot bookable after the others', () => {
    expect(starts(15, NOON_TO_THREE, [band(at(12), at(13))])).toEqual([
      at(13, 15),
    ]);
    expect(starts(15, NOON_TO_THREE, [band(at(13, 15), at(14, 15))])).toEqual([
      at(12),
    ]);
  });

  it('offers both touching slots while both are free', () => {
    expect(starts(15, TOUCHING)).toEqual([at(12), at(13)]);
  });

  it('closes a touching slot once its neighbour is booked, either way', () => {
    expect(starts(15, TOUCHING, [TOUCHING[0]])).toEqual([]);
    expect(starts(15, TOUCHING, [TOUCHING[1]])).toEqual([]);
    expect(starts(0, TOUCHING, [TOUCHING[0]])).toEqual([at(13)]);
  });

  it('lets a slot start exactly when the break ends, not a minute sooner', () => {
    const noon = [band(at(12), at(13))];
    expect(starts(15, [band(at(13, 15), at(14, 15))], noon)).toEqual([
      at(13, 15),
    ]);
    expect(starts(15, [band(at(13, 14), at(14, 14))], noon)).toEqual([]);
  });

  it('splits a slot by the length of the service being booked', () => {
    expect(starts(15, NOON_TO_THREE, [], 45)).toEqual([at(12), at(13), at(14)]);
  });

  it('never offers two starts of one slot that clash with each other', () => {
    for (const gap of [0, 15, 30, 120]) {
      const all = starts(gap, [band(at(6), at(20))]);
      for (const [i, start] of all.slice(1).entries()) {
        expect(
          clashesWithBuffer(
            band(all[i], all[i] + 60),
            band(start, start + 60),
            gap,
          ),
        ).toBe(false);
      }
    }
  });
});

describe('teacherDays reads the trainer’s own break', () => {
  const rows = (sessionGapMin: number | null): TeacherRows => ({
    dailySessionCap: 4,
    sessionGapMin,
    availabilityRules: [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({
      ...NOON_TO_THREE[0],
      weekday,
      effectiveFrom: todayCalendar(),
      effectiveTo: null,
    })),
    availabilityOverrides: [],
    leaves: [],
    bookingSessions: [],
  });
  const starts = (gap: number | null) =>
    teacherDays(rows(gap), 60, [], policy)(DAY).map((slot) => slot.fromMinute);

  it('null falls back to 15, 0 stays back to back, 30 is kept', () => {
    expect(starts(null)).toEqual([at(12), at(13, 15)]);
    expect(starts(0)).toEqual([at(12), at(13), at(14)]);
    expect(starts(30)).toEqual([at(12), at(13, 30)]);
  });
});
