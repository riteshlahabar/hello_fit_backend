import {
  deriveKycStatus,
  expiredDocuments,
  missingDocuments,
  unverifiedDocuments,
} from './onboarding';
import { doc, fullSet, policy } from '../../../test/onboarding-fixture';

describe('missingDocuments', () => {
  it('lists every required type when nothing is uploaded', () => {
    expect(missingDocuments(policy, [])).toEqual(policy.requiredDocuments);
  });

  it('is empty once every required type is present', () => {
    expect(missingDocuments(policy, fullSet())).toEqual([]);
  });

  it('counts a PENDING upload as present — submission does not wait on review', () => {
    expect(missingDocuments(policy, fullSet('PENDING'))).toEqual([]);
  });

  it('counts a REJECTED upload as missing, so the applicant must replace it', () => {
    const docs = fullSet().filter((d) => d.docType !== 'PAN');
    docs.push(doc('PAN', 'REJECTED'));
    expect(missingDocuments(policy, docs)).toEqual(['PAN']);
  });

  it('ignores extra documents that are not required', () => {
    expect(missingDocuments(policy, [...fullSet(), doc('OTHER')])).toEqual([]);
  });
});

describe('unverifiedDocuments', () => {
  it('ignores types that do not need verification', () => {
    // ADDRESS_PROOF is required but not in verificationRequired.
    const docs = fullSet().map((d) =>
      d.docType === 'ADDRESS_PROOF' ? doc('ADDRESS_PROOF', 'PENDING') : d,
    );
    expect(unverifiedDocuments(policy, docs)).toEqual([]);
  });

  it('reports a must-verify type still pending', () => {
    const docs = fullSet().map((d) =>
      d.docType === 'PAN'
        ? doc('PAN', 'PENDING')
        : d,
    );
    expect(unverifiedDocuments(policy, docs)).toEqual(['PAN']);
  });
});

describe('expiredDocuments', () => {
  const asOf = new Date('2026-11-07T00:00:00Z');

  it('flags a document past its expiry', () => {
    const docs = [doc('POLICE_VERIFICATION', 'VERIFIED', new Date('2026-10-01'))];
    expect(expiredDocuments(docs, asOf)).toHaveLength(1);
  });

  it('does not flag one expiring later, or one with no expiry at all', () => {
    const docs = [
      doc('POLICE_VERIFICATION', 'VERIFIED', new Date('2027-01-01')),
      doc('PAN', 'VERIFIED', null),
    ];
    expect(expiredDocuments(docs, asOf)).toEqual([]);
  });
});

describe('deriveKycStatus', () => {
  it('is NOT_SUBMITTED with no documents', () => {
    expect(deriveKycStatus(policy, [])).toBe('NOT_SUBMITTED');
  });

  it('is VERIFIED when every must-verify type is verified and unexpired', () => {
    expect(deriveKycStatus(policy, fullSet())).toBe('VERIFIED');
  });

  it('is PENDING while a must-verify type is still awaiting review', () => {
    expect(deriveKycStatus(policy, fullSet('PENDING'))).toBe('PENDING');
  });

  it('is REJECTED when any must-verify type was rejected — REJECTED beats PENDING', () => {
    const docs = fullSet('PENDING');
    docs[0] = doc(docs[0].docType, 'REJECTED');
    expect(deriveKycStatus(policy, docs)).toBe('REJECTED');
  });

  it('drops back to PENDING when a verified document has expired', () => {
    const docs = fullSet().map((d) =>
      d.docType === 'PAN'
        ? doc('PAN', 'VERIFIED', new Date('2020-01-01'))
        : d,
    );
    expect(deriveKycStatus(policy, docs)).toBe('PENDING');
  });

  it('ignores a rejected document of a type that needs no verification', () => {
    const docs = fullSet().map((d) =>
      d.docType === 'ADDRESS_PROOF' ? doc('ADDRESS_PROOF', 'REJECTED') : d,
    );
    expect(deriveKycStatus(policy, docs)).toBe('VERIFIED');
  });
});
