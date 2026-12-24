import { isReminderDue, minuteOf, moreOpenLabel } from './session-end-reminder.rule';

const at = (time: string) => new Date(`2026-12-24T${time}Z`);

describe('isReminderDue', () => {
  it('is due at once for a session never in a push', () => {
    expect(isReminderDue([null], at('10:00:00'), 30)).toBe(true);
  });

  it('is not due when nothing is open', () => {
    expect(isReminderDue([], at('10:00:00'), 30)).toBe(false);
  });

  it('is due every 30 minutes, and not a minute before', () => {
    const sent = [at('10:00:00')];
    expect(isReminderDue(sent, at('10:00:00'), 30)).toBe(false);
    expect(isReminderDue(sent, at('10:29:59'), 30)).toBe(false);
    expect(isReminderDue(sent, at('10:30:00'), 30)).toBe(true);
  });

  it('does not slip when one tick runs later in its minute than the next', () => {
    const sent = [minuteOf(at('10:00:01.200'))];
    expect(isReminderDue(sent, at('10:30:00.010'), 30)).toBe(true);
  });

  it('sends one after an outage, not the missed ones', () => {
    const back = at('13:10:00');
    expect(isReminderDue([at('10:00:00')], back, 30)).toBe(true);
    expect(isReminderDue([minuteOf(back)], at('13:11:00'), 30)).toBe(false);
  });

  it('keeps one rhythm for several open sessions', () => {
    // The second one's end passes: both go in one push, then every 30.
    expect(isReminderDue([at('10:00:00'), null], at('10:10:00'), 30)).toBe(true);
    const both = [at('10:10:00'), at('10:10:00')];
    expect(isReminderDue(both, at('10:30:00'), 30)).toBe(false);
    expect(isReminderDue(both, at('10:40:00'), 30)).toBe(true);
  });

  it('never runs faster than once a minute, whatever is saved', () => {
    expect(isReminderDue([at('10:00:00')], at('10:00:30'), 0)).toBe(false);
  });
});

describe('moreOpenLabel', () => {
  it('counts the others', () => {
    expect([0, 1, 2].map(moreOpenLabel)).toEqual([
      '',
      ' and 1 more session',
      ' and 2 more sessions',
    ]);
  });
});
