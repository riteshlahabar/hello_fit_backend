import { DEFAULT_SETTINGS } from '../settings/settings.defaults';
import {
  autoFlagReasons,
  canEdit,
  decidePublishing,
} from './review-publishing.rules';

const policy = DEFAULT_SETTINGS.review;

const COMPLETED = new Date('2026-11-01T10:00:00Z');
const at = (hours: number) =>
  new Date(COMPLETED.getTime() + hours * 3_600_000);

describe('decidePublishing — the double-blind rule', () => {
  it('holds a submitted review while the counter-party has not written theirs', () => {
    const decision = decidePublishing(
      {
        own: { state: 'SUBMITTED', submittedAt: at(1) },
        counterparty: { state: 'PENDING' },
        sessionCompletedAt: COMPLETED,
        now: at(2),
      },
      policy,
    );

    expect(decision).toEqual({
      publish: false,
      reason: 'WAITING_FOR_COUNTERPARTY',
    });
  });

  it('publishes as soon as both sides have submitted', () => {
    const decision = decidePublishing(
      {
        own: { state: 'SUBMITTED', submittedAt: at(1) },
        counterparty: { state: 'SUBMITTED', submittedAt: at(2) },
        sessionCompletedAt: COMPLETED,
        now: at(3),
      },
      policy,
    );

    expect(decision).toEqual({ publish: true, reason: 'BOTH_SUBMITTED' });
  });

  it('treats an already-published counter-party as submitted', () => {
    const decision = decidePublishing(
      {
        own: { state: 'SUBMITTED', submittedAt: at(1) },
        counterparty: { state: 'PUBLISHED' },
        sessionCompletedAt: COMPLETED,
        now: at(3),
      },
      policy,
    );

    expect(decision.publish).toBe(true);
  });

  it('publishes when the 7-day window closes, even if only one side wrote', () => {
    const decision = decidePublishing(
      {
        own: { state: 'SUBMITTED', submittedAt: at(1) },
        counterparty: null,
        sessionCompletedAt: COMPLETED,
        now: at(7 * 24),
      },
      policy,
    );

    expect(decision).toEqual({ publish: true, reason: 'WINDOW_CLOSED' });
  });

  it('keeps holding one minute before the window closes', () => {
    const decision = decidePublishing(
      {
        own: { state: 'SUBMITTED', submittedAt: at(1) },
        counterparty: null,
        sessionCompletedAt: COMPLETED,
        now: new Date(at(7 * 24).getTime() - 60_000),
      },
      policy,
    );

    expect(decision.publish).toBe(false);
  });

  it('never publishes a review that was not submitted', () => {
    const decision = decidePublishing(
      {
        own: { state: 'PENDING' },
        counterparty: { state: 'SUBMITTED', submittedAt: at(1) },
        sessionCompletedAt: COMPLETED,
        now: at(8 * 24),
      },
      policy,
    );

    expect(decision).toEqual({ publish: false, reason: 'NOT_SUBMITTED' });
  });

  it('never publishes a hidden review, even past the window', () => {
    const decision = decidePublishing(
      {
        own: { state: 'HIDDEN', submittedAt: at(1) },
        counterparty: { state: 'SUBMITTED' },
        sessionCompletedAt: COMPLETED,
        now: at(30 * 24),
      },
      policy,
    );

    expect(decision.publish).toBe(false);
  });
});

describe('canEdit', () => {
  it('allows editing inside the 24-hour lock', () => {
    expect(
      canEdit({ state: 'SUBMITTED', submittedAt: at(1) }, at(10), policy),
    ).toBe(true);
  });

  it('refuses after 24 hours', () => {
    expect(
      canEdit({ state: 'SUBMITTED', submittedAt: at(1) }, at(26), policy),
    ).toBe(false);
  });

  it('refuses for a hidden review', () => {
    expect(
      canEdit({ state: 'HIDDEN', submittedAt: at(1) }, at(2), policy),
    ).toBe(false);
  });

  it('refuses when nothing was submitted', () => {
    expect(canEdit({ state: 'PENDING' }, at(2), policy)).toBe(false);
  });
});

describe('autoFlagReasons', () => {
  it('passes an ordinary positive review', () => {
    expect(
      autoFlagReasons({ overallRating: 5, comment: 'Calm and punctual.' }, policy),
    ).toEqual([]);
  });

  it('flags abusive language', () => {
    expect(
      autoFlagReasons({ overallRating: 4, comment: 'What a fraud' }, policy),
    ).toContain('ABUSIVE_LANGUAGE');
  });

  it('flags a phone number, which is how people route around the platform', () => {
    expect(
      autoFlagReasons(
        { overallRating: 5, comment: 'Book me direct on 98765 43210' },
        policy,
      ),
    ).toContain('CONTACT_DETAILS');
  });

  it('flags an external link', () => {
    expect(
      autoFlagReasons(
        { overallRating: 5, comment: 'see myyoga.com for cheaper' },
        policy,
      ),
    ).toContain('EXTERNAL_LINK');
  });

  it('flags every 1-star review for a human to read', () => {
    expect(
      autoFlagReasons({ overallRating: 1, comment: 'Did not suit me' }, policy),
    ).toContain('LOW_RATING');
  });

  it('does not flag a 2-star review by rating alone', () => {
    expect(
      autoFlagReasons({ overallRating: 2, comment: 'Average' }, policy),
    ).toEqual([]);
  });

  it('handles a missing comment', () => {
    expect(autoFlagReasons({ overallRating: 4 }, policy)).toEqual([]);
  });
});
