import { requireStarted } from './client-absent.rule';

/** 25-12-2026, 07:00 in Kolkata, which is 01:30Z. */
const session = {
  sessionDate: new Date('2026-12-25T00:00:00.000Z'),
  fromMinute: 7 * 60,
};

describe('marking the client absent', () => {
  it('is refused until the start time in Kolkata', () => {
    expect(() =>
      requireStarted(session, new Date('2026-12-25T01:29:59.000Z')),
    ).toThrow(/only after the session starts, 25-12-2026 07:00/);
  });

  it('is allowed from the start time on', () => {
    expect(() =>
      requireStarted(session, new Date('2026-12-25T01:30:00.000Z')),
    ).not.toThrow();
    expect(() =>
      requireStarted(session, new Date('2026-12-26T01:30:00.000Z')),
    ).not.toThrow();
  });
});
