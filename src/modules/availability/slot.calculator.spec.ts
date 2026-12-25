import { DEFAULT_SETTINGS } from '../settings/settings.defaults';
import { computeSlots } from './slot.calculator';

const policy = DEFAULT_SETTINGS.scheduling;

// A fixed "today" and a date far enough ahead that lead time never interferes.
const NOW = new Date(2026, 10, 1, 9, 0);
const FUTURE = new Date(2026, 10, 10);

const at = (hour: number, minute = 0): number => hour * 60 + minute;

const baseInput = {
  date: FUTURE,
  now: NOW,
  serviceDurationMin: 60,
  availability: [{ startMinute: at(6), endMinute: at(10) }],
  busy: [],
  sessionGapMin: 30,
  sessionsToday: 0,
  dailySessionCap: 4,
};

describe('computeSlots', () => {
  const startsOf = (over: Partial<Parameters<typeof computeSlots>[0]>) =>
    computeSlots({ ...baseInput, sessionGapMin: 0, ...over }, policy).map(
      (slot) => slot.fromMinute,
    );
  const noonPair = [
    { startMinute: at(12), endMinute: at(13) },
    { startMinute: at(13), endMinute: at(14) },
  ];

  it('splits one long slot by the session length', () => {
    expect(startsOf({})).toEqual([at(6), at(7), at(8), at(9)]);
  });

  it('offers only the own start of touching slots, never between them', () => {
    expect(startsOf({ availability: noonPair })).toEqual([at(12), at(13)]);
  });

  it('keeps the slot right after a booked one', () => {
    expect(startsOf({ availability: noonPair, busy: [noonPair[0]] })).toEqual([
      at(13),
    ]);
  });

  it('lets a longer session run across touching slots', () => {
    expect(
      startsOf({ availability: noonPair, serviceDurationMin: 90 }),
    ).toEqual([at(12)]);
  });

  it('offers a start published twice only once', () => {
    expect(
      startsOf({ availability: [...noonPair, noonPair[0]] }),
    ).toEqual([at(12), at(13)]);
  });

  it('never returns a slot that would end after the availability band', () => {
    const slots = computeSlots(baseInput, policy);

    expect(slots.every((slot) => slot.toMinute <= at(10))).toBe(true);
  });

  it('blocks the break either side of an existing session', () => {
    const slots = computeSlots(
      {
        ...baseInput,
        busy: [{ startMinute: at(8), endMinute: at(9) }],
      },
      policy,
    );

    // 07:30 runs into the session and 09:00 starts as it ends — inside the
    // 30 minutes either side of it.
    expect(slots.map((slot) => slot.fromMinute)).toEqual([at(6)]);
  });

  it('returns nothing when the daily cap is reached', () => {
    expect(
      computeSlots({ ...baseInput, sessionsToday: 4 }, policy),
    ).toEqual([]);
  });

  it('returns nothing on a blocked day such as a holiday or approved leave', () => {
    expect(
      computeSlots({ ...baseInput, isBlockedDay: true }, policy),
    ).toEqual([]);
  });

  it('clips availability to institute working hours', () => {
    const slots = computeSlots(
      {
        ...baseInput,
        availability: [{ startMinute: at(3), endMinute: at(23) }],
      },
      policy,
    );

    expect(slots[0].fromMinute).toBeGreaterThanOrEqual(
      policy.instituteOpenMinute,
    );
    expect(slots.at(-1)!.toMinute).toBeLessThanOrEqual(
      policy.instituteCloseMinute,
    );
  });

  it('honours a date-specific block', () => {
    const slots = computeSlots(
      {
        ...baseInput,
        blockedBands: [{ startMinute: at(6), endMinute: at(8) }],
      },
      policy,
    );

    expect(slots.every((slot) => slot.fromMinute >= at(8))).toBe(true);
  });

  it('opens extra bands added for the date', () => {
    const slots = computeSlots(
      {
        ...baseInput,
        extraBands: [{ startMinute: at(18), endMinute: at(20) }],
      },
      policy,
    );

    expect(slots.some((slot) => slot.fromMinute === at(18))).toBe(true);
  });

  it('enforces the lead time for today', () => {
    const todayAt9 = new Date(2026, 10, 1, 9, 0);
    const slots = computeSlots(
      {
        ...baseInput,
        date: todayAt9,
        now: todayAt9,
        availability: [{ startMinute: at(6), endMinute: at(20) }],
      },
      policy,
    );

    // 09:00 now + 120 minutes lead time means nothing before 11:00.
    expect(slots.every((slot) => slot.fromMinute >= at(11))).toBe(true);
  });

  it('offers nothing for a date already past', () => {
    const slots = computeSlots(
      { ...baseInput, date: new Date(2026, 9, 1), now: NOW },
      policy,
    );

    expect(slots).toEqual([]);
  });

  it('offers nothing when the service is longer than any free band', () => {
    expect(
      computeSlots({ ...baseInput, serviceDurationMin: 600 }, policy),
    ).toEqual([]);
  });
});
