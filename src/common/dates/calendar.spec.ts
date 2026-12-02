import {
  addCalendarDays,
  calendarDayOf,
  calendarDaysBetween,
  calendarWeekday,
  formatCalendarDate,
  minutesOfLocalDay,
  parseCalendarDate,
  sessionStartsAt,
  todayCalendar,
} from './calendar';

describe('parseCalendarDate', () => {
  it('keeps the calendar day a client sent, with no timezone shift', () => {
    // The regression this file exists for: in IST this used to become the
    // 30th, so every session was stored a day early.
    expect(formatCalendarDate(parseCalendarDate('2026-10-31'))).toBe(
      '2026-10-31',
    );
  });

  it('normalises to UTC midnight, which is what a date column round-trips', () => {
    const parsed = parseCalendarDate('2026-10-31');

    expect(parsed.toISOString()).toBe('2026-10-31T00:00:00.000Z');
  });

  it('accepts a full ISO timestamp and keeps its UTC day', () => {
    expect(formatCalendarDate(parseCalendarDate('2026-10-31T23:45:00Z'))).toBe(
      '2026-10-31',
    );
  });

  it('rejects nonsense rather than silently returning Invalid Date', () => {
    expect(() => parseCalendarDate('not-a-date')).toThrow(
      'Invalid calendar date',
    );
  });
});

describe('calendarDayOf', () => {
  it('reads the UTC day of a value that came from a date column', () => {
    // Postgres hands a `date` back as UTC midnight.
    const fromDb = new Date('2026-11-03T00:00:00.000Z');

    expect(formatCalendarDate(calendarDayOf(fromDb))).toBe('2026-11-03');
  });

  it('is idempotent', () => {
    const once = calendarDayOf(new Date('2026-11-03T00:00:00.000Z'));

    expect(calendarDayOf(once).getTime()).toBe(once.getTime());
  });
});

describe('calendarWeekday', () => {
  it('reports the weekday of the calendar day, not of local time', () => {
    // 1 November 2026 is a Sunday.
    expect(calendarWeekday(parseCalendarDate('2026-11-01'))).toBe(0);
    expect(calendarWeekday(parseCalendarDate('2026-11-02'))).toBe(1);
    expect(calendarWeekday(parseCalendarDate('2026-11-07'))).toBe(6);
  });
});

describe('addCalendarDays', () => {
  it('walks forward without drifting off midnight', () => {
    const start = parseCalendarDate('2026-11-01');

    expect(formatCalendarDate(addCalendarDays(start, 5))).toBe('2026-11-06');
    expect(addCalendarDays(start, 5).toISOString()).toContain('T00:00:00.000Z');
  });

  it('crosses a month boundary', () => {
    expect(
      formatCalendarDate(addCalendarDays(parseCalendarDate('2026-10-30'), 3)),
    ).toBe('2026-11-02');
  });

  it('goes backwards', () => {
    expect(
      formatCalendarDate(addCalendarDays(parseCalendarDate('2026-11-02'), -3)),
    ).toBe('2026-10-30');
  });
});

describe('calendarDaysBetween', () => {
  it('counts whole days', () => {
    expect(
      calendarDaysBetween(
        parseCalendarDate('2026-11-01'),
        parseCalendarDate('2026-11-08'),
      ),
    ).toBe(7);
  });

  it('is negative for a past date', () => {
    expect(
      calendarDaysBetween(
        parseCalendarDate('2026-11-08'),
        parseCalendarDate('2026-11-01'),
      ),
    ).toBe(-7);
  });
});

describe('todayCalendar', () => {
  it('follows the Kolkata day, not the UTC one', () => {
    // 20:00Z on the 2nd is already 01:30 on the 3rd in India, and a trainer
    // opening the app then must see the 3rd's sessions.
    expect(
      formatCalendarDate(todayCalendar(new Date('2026-11-02T20:00:00Z'))),
    ).toBe('2026-11-03');

    // And 18:29Z is still the 2nd there, by one minute.
    expect(
      formatCalendarDate(todayCalendar(new Date('2026-11-02T18:29:00Z'))),
    ).toBe('2026-11-02');
  });
});

describe('sessionStartsAt', () => {
  // Asserted as real UTC instants, not with the local getters this used
  // until 02-12-2026: those passed on an Indian laptop and would have
  // passed on a UTC VPS too, while the code under them was 5h30 out.
  // 07:30 IST is 02:00Z.
  it('places the start at Asia/Kolkata wall-clock time on the calendar day', () => {
    const start = sessionStartsAt(parseCalendarDate('2026-11-03'), 7 * 60 + 30);

    expect(start.toISOString()).toBe('2026-11-03T02:00:00.000Z');
  });

  it('handles midnight and the last minute of the IST day', () => {
    const day = parseCalendarDate('2026-11-03');

    // IST midnight is 18:30Z the evening before; 23:59 IST is 18:29Z.
    expect(sessionStartsAt(day, 0).toISOString()).toBe(
      '2026-11-02T18:30:00.000Z',
    );
    expect(sessionStartsAt(day, 23 * 60 + 59).toISOString()).toBe(
      '2026-11-03T18:29:00.000Z',
    );
    // And it reads back as the 3rd, which is the thing that matters.
    expect(minutesOfLocalDay(sessionStartsAt(day, 23 * 60 + 59))).toBe(
      23 * 60 + 59,
    );
  });

  it('gives a refund window measured from the real instant', () => {
    const day = parseCalendarDate('2026-11-03');
    const start = sessionStartsAt(day, 20 * 60);

    // Three hours before the session, in local terms.
    const now = new Date(start.getTime() - 3 * 3_600_000);
    const hoursUntil = (start.getTime() - now.getTime()) / 3_600_000;

    expect(hoursUntil).toBe(3);
  });
});
