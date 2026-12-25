import {
  clashesWithBuffer,
  formatMinute,
  mergeBands,
  subtractBands,
} from './slot.calculator';

const at = (hour: number, minute = 0): number => hour * 60 + minute;

describe('mergeBands', () => {
  it('merges overlapping bands', () => {
    expect(
      mergeBands([
        { startMinute: 60, endMinute: 120 },
        { startMinute: 100, endMinute: 180 },
      ]),
    ).toEqual([{ startMinute: 60, endMinute: 180 }]);
  });

  it('merges touching bands', () => {
    expect(
      mergeBands([
        { startMinute: 60, endMinute: 120 },
        { startMinute: 120, endMinute: 180 },
      ]),
    ).toEqual([{ startMinute: 60, endMinute: 180 }]);
  });

  it('keeps separate bands apart', () => {
    expect(
      mergeBands([
        { startMinute: 60, endMinute: 120 },
        { startMinute: 200, endMinute: 260 },
      ]),
    ).toHaveLength(2);
  });
});

describe('subtractBands', () => {
  it('splits a band when a block lands in the middle', () => {
    expect(
      subtractBands(
        [{ startMinute: 0, endMinute: 300 }],
        [{ startMinute: 100, endMinute: 200 }],
      ),
    ).toEqual([
      { startMinute: 0, endMinute: 100 },
      { startMinute: 200, endMinute: 300 },
    ]);
  });

  it('removes a band entirely when fully blocked', () => {
    expect(
      subtractBands(
        [{ startMinute: 100, endMinute: 200 }],
        [{ startMinute: 0, endMinute: 300 }],
      ),
    ).toEqual([]);
  });

  it('leaves a band untouched when the block does not overlap', () => {
    expect(
      subtractBands(
        [{ startMinute: 100, endMinute: 200 }],
        [{ startMinute: 300, endMinute: 400 }],
      ),
    ).toEqual([{ startMinute: 100, endMinute: 200 }]);
  });
});

describe('clashesWithBuffer', () => {
  it('detects a clash inside the buffer window', () => {
    expect(
      clashesWithBuffer(
        { startMinute: at(9), endMinute: at(10) },
        { startMinute: at(10, 15), endMinute: at(11) },
        30,
      ),
    ).toBe(true);
  });

  it('allows a gap wider than the buffer', () => {
    expect(
      clashesWithBuffer(
        { startMinute: at(9), endMinute: at(10) },
        { startMinute: at(11), endMinute: at(12) },
        30,
      ),
    ).toBe(false);
  });
});

describe('formatMinute', () => {
  it('formats minutes from midnight as HH:mm', () => {
    expect(formatMinute(0)).toBe('00:00');
    expect(formatMinute(390)).toBe('06:30');
    expect(formatMinute(1_439)).toBe('23:59');
  });
});
