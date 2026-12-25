import {
  allowedTransitions,
  canTransition,
  stageProgressPercent,
} from './onboarding';
import { fullPolicy, policy } from '../../../test/onboarding-fixture';

describe('allowedTransitions', () => {
  it('offers both decisions straight from APPLIED', () => {
    expect(allowedTransitions(policy, 'APPLIED')).toEqual([
      'DOCUMENTS_SUBMITTED',
      'APPROVED',
      'REJECTED',
    ]);
  });

  it('allows one step back, so ops can undo a misclick', () => {
    expect(allowedTransitions(policy, 'DOCUMENTS_SUBMITTED')).toEqual([
      'APPLIED',
      'APPROVED',
      'REJECTED',
    ]);
  });

  it('does not allow rejecting someone already approved', () => {
    expect(allowedTransitions(policy, 'APPROVED')).toEqual([
      'DOCUMENTS_SUBMITTED',
    ]);
  });

  it('reopens a rejected application, or approves it outright', () => {
    expect(allowedTransitions(policy, 'REJECTED')).toEqual([
      'APPLIED',
      'APPROVED',
    ]);
  });

  it('still steps through the optional stages when policy enables them', () => {
    expect(allowedTransitions(fullPolicy, 'SCREENING_CALL')).toEqual([
      'DOCUMENTS_SUBMITTED',
      'DEMO_SESSION',
      'APPROVED',
      'REJECTED',
    ]);
  });

  it('lets ops move an applicant out of a stage the policy has since disabled', () => {
    const next = allowedTransitions(policy, 'DEMO_SESSION');
    expect(next).toContain('APPROVED');
    expect(next).toContain('REJECTED');
  });
});

describe('canTransition', () => {
  it('permits a legal step', () => {
    expect(canTransition(fullPolicy, 'DEMO_SESSION', 'APPROVED')).toBe(true);
  });

  // Not the queue any more: admin approves from wherever the applicant sits
  // and `canApprove` is what refuses an incomplete one.
  it('permits approval straight from APPLIED', () => {
    expect(canTransition(policy, 'APPLIED', 'APPROVED')).toBe(true);
  });

  it('refuses a transition to the same stage', () => {
    expect(canTransition(policy, 'APPLIED', 'APPLIED')).toBe(false);
  });
});

describe('stageProgressPercent', () => {
  it('runs 0 to 100 across the three live stages', () => {
    expect(stageProgressPercent(policy, 'APPLIED')).toBe(0);
    expect(stageProgressPercent(policy, 'DOCUMENTS_SUBMITTED')).toBe(50);
    expect(stageProgressPercent(policy, 'APPROVED')).toBe(100);
  });

  it('runs 0 to 100 across the full pipeline when it is enabled', () => {
    expect(stageProgressPercent(fullPolicy, 'DOCUMENTS_SUBMITTED')).toBe(25);
    expect(stageProgressPercent(fullPolicy, 'SCREENING_CALL')).toBe(50);
    expect(stageProgressPercent(fullPolicy, 'DEMO_SESSION')).toBe(75);
  });

  it('rescales when a step is disabled, so nobody is stranded below 100', () => {
    const noDemo = { ...fullPolicy, demoSessionRequired: false };
    expect(stageProgressPercent(noDemo, 'SCREENING_CALL')).toBe(67);
    expect(stageProgressPercent(noDemo, 'APPROVED')).toBe(100);
  });

  it('is 0 for a rejected application', () => {
    expect(stageProgressPercent(policy, 'REJECTED')).toBe(0);
  });
});
