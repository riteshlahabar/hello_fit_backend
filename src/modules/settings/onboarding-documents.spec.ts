import { withOptionalDocuments } from './onboarding-documents';
import { DEFAULT_SETTINGS } from './settings.defaults';

describe('withOptionalDocuments', () => {
  const base = DEFAULT_SETTINGS.onboarding;

  it('drops an optional type a saved row still lists as required', () => {
    const merged = {
      ...base,
      requiredDocuments: ['ID_PROOF', 'POLICE_VERIFICATION', 'PAN'],
      optionalDocuments: ['POLICE_VERIFICATION'],
    };
    expect(withOptionalDocuments(merged).requiredDocuments).toEqual([
      'ID_PROOF',
      'PAN',
    ]);
  });

  it('does not wait for an optional type to be verified either', () => {
    const merged = {
      ...base,
      verificationRequired: ['ID_PROOF', 'POLICE_VERIFICATION'],
      optionalDocuments: ['POLICE_VERIFICATION'],
    };
    expect(withOptionalDocuments(merged).verificationRequired).toEqual([
      'ID_PROOF',
    ]);
  });

  it('leaves the list alone when nothing is optional', () => {
    const merged = {
      ...base,
      requiredDocuments: ['ID_PROOF', 'POLICE_VERIFICATION'],
      optionalDocuments: [],
    };
    expect(withOptionalDocuments(merged).requiredDocuments).toEqual([
      'ID_PROOF',
      'POLICE_VERIFICATION',
    ]);
  });
});
