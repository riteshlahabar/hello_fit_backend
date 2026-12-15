import { byNextSession, nearestSessions, nextSession } from './session-order';

const day = (d: number) => new Date(Date.UTC(2026, 11, d));
const row = (d: number, status = 'ASSIGNED') => ({
  sessionDate: day(d),
  fromMinute: 540,
  status,
});
const TODAY = day(15);
const days = (rows: Array<{ sessionDate: Date }>) =>
  rows.map((r) => r.sessionDate.getUTCDate());

describe('nextSession', () => {
  it('is the nearest one ahead, not the last', () => {
    expect(nextSession([row(23), row(16), row(14)], TODAY)).toEqual(row(16));
  });

  it('skips a completed one', () => {
    const rows = [row(23), row(16, 'COMPLETED')];
    expect(nextSession(rows, TODAY)).toEqual(row(23));
  });

  it('falls back to the last open one, then to the last', () => {
    const past = [row(10), row(12), row(13, 'COMPLETED')];
    expect(nextSession(past, TODAY)).toEqual(row(12));
    const done = [row(10, 'COMPLETED'), row(12, 'COMPLETED')];
    expect(nextSession(done, TODAY)).toEqual(row(12, 'COMPLETED'));
  });
});

it('orders cards by the soonest, finished ones after', () => {
  const cards = [row(9, 'COMPLETED'), row(23), row(12, 'COMPLETED'), row(16)];
  expect(days(cards.sort(byNextSession(TODAY)))).toEqual([16, 23, 12, 9]);
});

it('keeps the sessions nearest today, in date order', () => {
  const rows = [20, 18, 16, 14, 12, 10].map((d) => row(d));
  expect(days(nearestSessions(rows, TODAY, 2))).toEqual([16, 18]);
  expect(days(nearestSessions(rows, TODAY, 5))).toEqual([12, 14, 16, 18, 20]);
});
