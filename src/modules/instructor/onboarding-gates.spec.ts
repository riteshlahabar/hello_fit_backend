import {
  canApprove,
  canSubmitForReview,
  deriveKycStatus,
  isEligibleForWork,
  missingProfileFields,
} from './onboarding';
import {
  applicant,
  doc,
  fullSet,
  policy,
} from '../../../test/onboarding-fixture';

describe('missingProfileFields', () => {
  it('is empty for a complete applicant', () => {
    expect(missingProfileFields(applicant())).toEqual([]);
  });

  it('names each gap', () => {
    expect(
      missingProfileFields(
        applicant({ name: '  ', bio: '', specialisations: [] }),
      ),
    ).toEqual(['name', 'bio', 'specialisations']);
  });

  // Client, 02-12-2026: the pick is what decides which certificates are
  // mandatory, so an application without it cannot be judged at all.
  it('requires the experience option', () => {
    expect(missingProfileFields(applicant({ experienceOption: null }))).toEqual(
      ['experience'],
    );
  });

  // Both were dropped on 19-11-2026: neither has a screen in the design pack,
  // so the gate could never be passed from the trainer app.
  it('does not require languages', () => {
    expect(missingProfileFields(applicant({ languages: [] }))).toEqual([]);
  });

  it('does not require a home base, though the columns stay for ranking', () => {
    expect(
      missingProfileFields(
        applicant({ homeBaseLat: null, homeBaseLng: null }),
      ),
    ).toEqual([]);
  });

  it('does not require experienceYears — a new teacher may have none', () => {
    expect(missingProfileFields(applicant({ experienceYears: 0 }))).toEqual([]);
  });
});

describe('canSubmitForReview', () => {
  it('passes with a complete profile, all documents and the code accepted', () => {
    expect(canSubmitForReview(policy, applicant(), fullSet('PENDING'))).toEqual({
      ok: true,
      reasons: [],
    });
  });

  it('refuses without the code of conduct', () => {
    const gate = canSubmitForReview(
      policy,
      applicant({ codeOfConductAt: null }),
      fullSet('PENDING'),
    );
    expect(gate.ok).toBe(false);
    expect(gate.reasons).toEqual(['Accept the code of conduct']);
  });

  it('reports every reason at once, not just the first', () => {
    const gate = canSubmitForReview(
      policy,
      applicant({ bio: null, codeOfConductAt: null }),
      [],
    );
    expect(gate.ok).toBe(false);
    expect(gate.reasons).toHaveLength(3);
  });

  it('does not require documents to be verified yet', () => {
    expect(canSubmitForReview(policy, applicant(), fullSet('PENDING')).ok).toBe(
      true,
    );
  });
});

describe('canApprove', () => {
  it('passes when everything is verified', () => {
    expect(canApprove(policy, applicant(), fullSet()).ok).toBe(true);
  });

  it('refuses while a must-verify document is only pending', () => {
    const gate = canApprove(policy, applicant(), fullSet('PENDING'));
    expect(gate.ok).toBe(false);
    expect(gate.reasons.join(' ')).toContain('Awaiting verification');
  });

  it('refuses on an expired document even when everything else is verified', () => {
    const docs = fullSet().map((d) =>
      d.docType === 'PAN'
        ? doc('PAN', 'VERIFIED', new Date('2020-01-01'))
        : d,
    );
    const gate = canApprove(policy, applicant(), docs);
    expect(gate.ok).toBe(false);
    expect(gate.reasons.join(' ')).toContain('Expired documents');
  });

  it('ignores an expired optional document — the admin judges it', () => {
    const docs = [
      ...fullSet(),
      doc('POLICE_VERIFICATION', 'VERIFIED', new Date('2020-01-01')),
    ];
    expect(canApprove(policy, applicant(), docs).ok).toBe(true);
    expect(deriveKycStatus(policy, docs)).toBe('VERIFIED');
  });

  it('is strictly stronger than canSubmitForReview', () => {
    const docs = fullSet('PENDING');
    expect(canSubmitForReview(policy, applicant(), docs).ok).toBe(true);
    expect(canApprove(policy, applicant(), docs).ok).toBe(false);
  });
});

describe('isEligibleForWork', () => {
  it('accepts an approved, verified teacher with current documents', () => {
    expect(isEligibleForWork('APPROVED', 'VERIFIED', fullSet())).toBe(true);
  });

  it('refuses before approval, even with KYC verified', () => {
    expect(isEligibleForWork('DEMO_SESSION', 'VERIFIED', fullSet())).toBe(false);
  });

  it('refuses an approved teacher whose KYC is not verified', () => {
    expect(isEligibleForWork('APPROVED', 'PENDING', fullSet())).toBe(false);
  });

  it('refuses an approved, verified teacher holding an expired document', () => {
    const docs = [...fullSet(), doc('PAN', 'VERIFIED', new Date('2020-01-01'))];
    expect(isEligibleForWork('APPROVED', 'VERIFIED', docs)).toBe(false);
  });
});
