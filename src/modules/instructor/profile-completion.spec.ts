import { profileCompletion, type CompletionInput } from './profile-completion';

/** Everything filled — 8 of 8, so each test below removes exactly one thing. */
const complete: CompletionInput = {
  name: 'Asha Rao',
  photoUrl: 'https://files/photo.jpg',
  dob: new Date(Date.UTC(1994, 4, 12)),
  bio: 'Twelve years teaching hatha yoga to beginners and seniors.',
  experienceYears: 12,
  qualification: 'Yoga Alliance RYT-500',
  specialisations: ['Yoga'],
  addressLine: '14 Lane 3, Baner',
  city: 'Pune',
  pincode: '411045',
  emergencyContactName: 'R Rao',
  emergencyContactRelation: 'Spouse',
  emergencyContactMobile: '9812345678',
  missingDocuments: [],
  hasBankAccount: true,
  hasAvailabilityRange: true,
};

const percentWithout = (overrides: Partial<CompletionInput>): number =>
  profileCompletion({ ...complete, ...overrides }).percent;

describe('profileCompletion', () => {
  it('reports 100% and no next step when everything is filled', () => {
    const result = profileCompletion(complete);
    expect(result.percent).toBe(100);
    expect(result.completedSteps).toBe(8);
    expect(result.totalSteps).toBe(8);
    expect(result.nextStep).toBeNull();
  });

  it('reports 0% for an empty profile', () => {
    const result = profileCompletion({
      name: '',
      experienceYears: 0,
      specialisations: [],
      missingDocuments: ['ID_PROOF'],
      hasBankAccount: false,
      hasAvailabilityRange: false,
    });
    expect(result.percent).toBe(0);
    expect(result.nextStep).toBe('photo');
  });

  it('drops one eighth per unfinished step', () => {
    // 7 of 8 = 87.5, rounded.
    expect(percentWithout({ photoUrl: null })).toBe(88);
    expect(percentWithout({ hasBankAccount: false })).toBe(88);
    expect(percentWithout({ hasAvailabilityRange: false })).toBe(88);
    expect(percentWithout({ missingDocuments: ['ID_PROOF'] })).toBe(88);
    expect(percentWithout({ specialisations: [] })).toBe(88);
  });

  it('names the first unfinished step, in wizard order', () => {
    expect(
      profileCompletion({ ...complete, bio: null, photoUrl: null }).nextStep,
    ).toBe('photo');
    expect(profileCompletion({ ...complete, bio: null }).nextStep).toBe(
      'professional',
    );
    expect(
      profileCompletion({ ...complete, hasAvailabilityRange: false }).nextStep,
    ).toBe('availability');
  });

  it('needs the whole address block, not one line of it', () => {
    expect(percentWithout({ pincode: null })).toBe(88);
    expect(percentWithout({ emergencyContactMobile: null })).toBe(88);
    expect(percentWithout({ emergencyContactRelation: '   ' })).toBe(88);
  });

  // The same 20-character floor page 14 enforces, so the ring cannot call a
  // bio done that the screen would refuse to save.
  it('holds the professional step to the 20-character bio rule', () => {
    expect(percentWithout({ bio: 'Yoga teacher.' })).toBe(88);
    expect(percentWithout({ bio: 'Yoga teacher for twelve years.' })).toBe(100);
  });

  it('treats zero years of experience as unfinished', () => {
    expect(percentWithout({ experienceYears: 0 })).toBe(88);
  });

  it('treats whitespace as empty', () => {
    expect(percentWithout({ name: '   ' })).toBe(88);
    expect(percentWithout({ qualification: '  ' })).toBe(88);
  });

  // Deliberate: `UNDISCLOSED` is both the column default and a real answer, so
  // counting gender would park "Prefer not to say" below 100% forever.
  it('does not count gender, even though page 12 stars it', () => {
    expect(profileCompletion(complete).steps.map((s) => s.key)).toEqual([
      'photo',
      'personal',
      'address',
      'professional',
      'categories',
      'documents',
      'bank',
      'availability',
    ]);
  });
});
