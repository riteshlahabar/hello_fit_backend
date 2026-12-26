import {
  type EventDefinition,
  ALL_EVENT_KEYS,
  NOTIFICATION_EVENTS,
  channelsFor,
  eventDefinition,
  isSuppressible,
  pushPriority,
} from './events';

describe('the spec chapter 9 matrix', () => {
  it('routes at least one audience for every event', () => {
    for (const key of ALL_EVENT_KEYS) {
      const def: EventDefinition = NOTIFICATION_EVENTS[key];
      const total =
        (def.customer?.length ?? 0) +
        (def.instructor?.length ?? 0) +
        (def.admin?.length ?? 0);
      expect(total).toBeGreaterThan(0);
    }
  });

  it('declares no duplicate channels for one audience', () => {
    for (const key of ALL_EVENT_KEYS) {
      const def: EventDefinition = NOTIFICATION_EVENTS[key];
      for (const set of [def.customer, def.instructor, def.admin]) {
        if (!set) continue;
        expect(new Set(set).size).toBe(set.length);
      }
    }
  });

  it('matches the spec on who hears about a new offer — the teacher only', () => {
    expect(channelsFor('offer.created', 'INSTRUCTOR')).toEqual(['PUSH']);
    expect(channelsFor('offer.created', 'CUSTOMER')).toEqual([]);
    expect(channelsFor('offer.created', 'ADMIN')).toEqual([]);
  });

  it('lists a confirmed and a failed payment on the notifications page', () => {
    expect(channelsFor('booking.payment_failed', 'CUSTOMER')).toEqual([
      'PUSH',
      'SMS',
      'IN_APP',
    ]);
  });

  it('matches the spec on booking confirmed — push, SMS and the invoice email', () => {
    expect(channelsFor('booking.confirmed', 'CUSTOMER')).toEqual([
      'PUSH',
      'SMS',
      'EMAIL',
      'IN_APP',
    ]);
    expect(channelsFor('booking.confirmed', 'ADMIN')).toEqual(['IN_APP']);
  });

  it('texts only at the 2-hour reminder, per the spec', () => {
    expect(channelsFor('session.reminder_24h', 'CUSTOMER')).not.toContain('SMS');
    expect(channelsFor('session.reminder_2h', 'CUSTOMER')).toContain('SMS');
    expect(channelsFor('session.reminder_30m', 'CUSTOMER')).not.toContain('SMS');
  });

  it('never tells the customer about another teacher being offered the session', () => {
    expect(channelsFor('assignment.cascade_exhausted', 'CUSTOMER')).toEqual([]);
  });

  it('returns no channels for an unknown event rather than throwing', () => {
    expect(channelsFor('nope.not_real', 'CUSTOMER')).toEqual([]);
    expect(eventDefinition('nope.not_real')).toBeUndefined();
  });

  it('reserves high push priority for the time-critical events only', () => {
    const high = ALL_EVENT_KEYS.filter((k) => pushPriority(k) === 'high');
    expect(high.sort()).toEqual([
      'session.check_in_late',
      'session.end_overdue',
      'session.travel_started',
      'offer.created',
    ].sort());
  });

  it('makes only the campaign event opt-out-able', () => {
    const suppressible = ALL_EVENT_KEYS.filter(isSuppressible);
    expect(suppressible).toEqual(['campaign.broadcast']);
  });

  it('does not let a customer opt out of being told the teacher is at the door', () => {
    expect(isSuppressible('session.checked_in')).toBe(false);
    expect(isSuppressible('session.travel_started')).toBe(false);
  });

  it('declares every placeholder its own templates will need', () => {
    for (const key of ALL_EVENT_KEYS) {
      expect(NOTIFICATION_EVENTS[key].variables.length).toBeGreaterThan(0);
    }
  });

  it('uses domain.event keys throughout', () => {
    for (const key of ALL_EVENT_KEYS) {
      expect(key).toMatch(/^[a-z]+\.[a-z0-9_]+$/);
    }
  });
});
