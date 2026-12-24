import { DEFAULT_SETTINGS } from '../settings/settings.defaults';
import { rangeErrors } from './range.validator';

const policy = DEFAULT_SETTINGS.scheduling;

/** UTC midnight, the way every calendar date in this schema is stored. */
const on = (yyyy: number, mm: number, dd: number): Date =>
  new Date(Date.UTC(yyyy, mm - 1, dd));

const TODAY = on(2026, 12, 2);
const at = (hour: number, minute = 0): number => hour * 60 + minute;

const base = {
  fromDate: on(2026, 12, 7),
  toDate: on(2026, 12, 13),
  weekdays: [1, 2, 3, 4, 5],
  slots: [{ startMinute: at(9), endMinute: at(12) }],
};

const errorsFor = (overrides: Partial<typeof base> = {}): string[] =>
  rangeErrors({ ...base, ...overrides }, policy, TODAY);

describe('rangeErrors — dates', () => {
  it('accepts a plain weekly range', () => {
    expect(errorsFor()).toEqual([]);
  });

  it('accepts a single date, From = To', () => {
    expect(
      errorsFor({ fromDate: on(2026, 12, 7), toDate: on(2026, 12, 7) }),
    ).toEqual([]);
  });

  it('accepts a range starting today', () => {
    expect(errorsFor({ fromDate: TODAY, toDate: on(2026, 12, 13) })).toEqual([]);
  });

  it('refuses To before From', () => {
    const errors = errorsFor({
      fromDate: on(2026, 12, 13),
      toDate: on(2026, 12, 7),
    });
    expect(errors).toContain('To date cannot be before From date');
  });

  it('refuses a From date in the past', () => {
    const errors = errorsFor({
      fromDate: on(2026, 11, 30),
      toDate: on(2026, 12, 13),
    });
    expect(errors.some((e) => e.includes('cannot be in the past'))).toBe(true);
  });

  // A typo'd year would otherwise save a range nothing ever sweeps up.
  it('refuses a range longer than two years', () => {
    const errors = errorsFor({ toDate: on(2206, 12, 13) });
    expect(errors.some((e) => e.includes('730 days'))).toBe(true);
  });
});

describe('rangeErrors — slots', () => {
  it('refuses an end at or before the start', () => {
    expect(
      errorsFor({ slots: [{ startMinute: at(12), endMinute: at(9) }] }),
    ).toEqual(['Slot 1: the end time must be after the start time']);

    expect(
      errorsFor({ slots: [{ startMinute: at(9), endMinute: at(9) }] }),
    ).toEqual(['Slot 1: the end time must be after the start time']);
  });

  // One message per bad row, not three — the screen shows these verbatim.
  it('reports a reversed slot once', () => {
    expect(
      errorsFor({ slots: [{ startMinute: at(4), endMinute: at(3, 5) }] }),
    ).toHaveLength(1);
  });

  it('refuses times off the granularity step', () => {
    const errors = errorsFor({
      slots: [{ startMinute: at(9, 5), endMinute: at(12) }],
    });
    expect(errors).toContain('Slot 1: times must fall on 15-minute steps');
  });

  it('accepts 12:00-13:00 with 13:15-14:15 after the gap, not 13:10', () => {
    const noon = { startMinute: at(12), endMinute: at(13) };
    const after = (minute: number) => ({
      startMinute: at(13, minute),
      endMinute: at(14, minute),
    });

    expect(errorsFor({ slots: [noon, after(15)] })).toEqual([]);
    expect(errorsFor({ slots: [noon, after(10)] })).toEqual([
      'Slot 2: times must fall on 15-minute steps',
    ]);
  });

  it('refuses a slot outside the institute window', () => {
    const errors = errorsFor({
      slots: [{ startMinute: at(2), endMinute: at(4) }],
    });
    expect(errors.some((e) => e.includes('must sit between'))).toBe(true);
  });

  it('allows a slot flush against both ends of the window', () => {
    expect(
      errorsFor({
        slots: [
          {
            startMinute: policy.instituteOpenMinute,
            endMinute: policy.instituteCloseMinute,
          },
        ],
      }),
    ).toEqual([]);
  });
});

describe('rangeErrors — overlap inside one save', () => {
  it('refuses two slots that cover the same minutes', () => {
    const errors = errorsFor({
      slots: [
        { startMinute: at(9), endMinute: at(12) },
        { startMinute: at(11), endMinute: at(14) },
      ],
    });
    expect(errors.some((e) => e.includes('overlap'))).toBe(true);
  });

  it('names the slots in the order they were sent, not sorted order', () => {
    const errors = errorsFor({
      slots: [
        { startMinute: at(11), endMinute: at(14) },
        { startMinute: at(9), endMinute: at(12) },
      ],
    });
    expect(errors[0]).toContain('Slot 2 and slot 1 overlap');
  });

  it('allows slots that merely touch', () => {
    expect(
      errorsFor({
        slots: [
          { startMinute: at(9), endMinute: at(12) },
          { startMinute: at(12), endMinute: at(14) },
        ],
      }),
    ).toEqual([]);
  });
});
