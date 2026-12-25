import {
  allowedPayoutTransitions,
  canTransitionPayout,
  isPayoutClosed,
  isPayoutEditable,
} from './payout.calculator';

describe('payout status machine', () => {
  it('walks the happy path', () => {
    expect(canTransitionPayout('DRAFT', 'APPROVED')).toBe(true);
    expect(canTransitionPayout('APPROVED', 'INITIATED')).toBe(true);
    expect(canTransitionPayout('INITIATED', 'PROCESSING')).toBe(true);
    expect(canTransitionPayout('PROCESSING', 'PAID')).toBe(true);
  });

  it('lets a manual bank transfer skip PROCESSING', () => {
    expect(canTransitionPayout('INITIATED', 'PAID')).toBe(true);
  });

  it('refuses to pay without approval', () => {
    expect(canTransitionPayout('DRAFT', 'PAID')).toBe(false);
    expect(canTransitionPayout('DRAFT', 'INITIATED')).toBe(false);
  });

  it('treats PAID as terminal — money has already left', () => {
    expect(allowedPayoutTransitions('PAID')).toEqual([]);
    expect(canTransitionPayout('PAID', 'FAILED')).toBe(false);
    expect(isPayoutClosed('PAID')).toBe(true);
  });

  it('allows a failed payout to be retried after approval', () => {
    expect(canTransitionPayout('FAILED', 'APPROVED')).toBe(true);
    expect(canTransitionPayout('FAILED', 'PAID')).toBe(false);
  });

  it('only a draft is editable', () => {
    expect(isPayoutEditable('DRAFT')).toBe(true);
    for (const s of ['APPROVED', 'INITIATED', 'PROCESSING', 'PAID', 'FAILED'] as const) {
      expect(isPayoutEditable(s)).toBe(false);
    }
  });

  it('refuses a transition to the same status', () => {
    for (const s of ['DRAFT', 'APPROVED', 'INITIATED', 'PROCESSING', 'PAID', 'FAILED'] as const) {
      expect(canTransitionPayout(s, s)).toBe(false);
    }
  });
});
