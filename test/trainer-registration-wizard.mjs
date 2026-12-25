/**
 * The wizard pages themselves (12 → 13 → 14 → 15 → 16 → 18 → 20), one PATCH or
 * upload per screen. Lifted out of `smoke-trainer-registration.mjs` to keep
 * both files under 200 lines; that suite owns the gate on either side.
 */
import { day } from './smoke-harness.mjs';
import { uploadTo } from './multipart-upload.mjs';

/**
 * Every type `settings.defaults.onboarding.requiredDocuments` demands.
 *
 * `PHOTO` left the list on 26-11-2026 (client) with page 16's photo row —
 * page 12 takes the photo, and demanding it again as a document blocked every
 * approval. This constant was not updated at the time, so the suite carried
 * one stale failure until 01-12-2026.
 */
export const REQUIRED_DOCUMENTS = [
  'ID_PROOF',
  'ADDRESS_PROOF',
  'PAN',
  'BANK_DETAILS',
  'YOGA_CERTIFICATION',
];

/** Optional since 10-12-2026 (client) — uploaded anyway, never gating. */
const OPTIONAL_DOCUMENTS = ['POLICE_VERIFICATION'];

/**
 * The certificates the picked experience option makes mandatory on top of the
 * list above (client, 02-12-2026). `PT_SP_1Y_PLUS` is picked on page 14 below,
 * so both of these are demanded before submit and must be verified before
 * approval.
 */
const OPTION_CERTIFICATES = [
  'PERSONAL_TRAINER_CERT',
  'SPECIAL_POPULATION_CERT',
];

/** Fills in every page. `onboarding` re-reads the checklist off the profile. */
export async function walkWizard(s, token, onboarding) {
  /** One wizard step: the app saves each screen with its own PATCH. */
  const patch = (body, expect = 200) =>
    s.call('PATCH', '/app/instructor/profile', body, expect, 'instructor');

  s.section('page 12 — create profile');
  const page12 = await patch({ name: 'Registration Smoke', dob: '1994-03-18', gender: 'FEMALE' });
  s.check('name stored', page12?.data?.name, 'Registration Smoke');
  s.check('gender stored', page12?.data?.gender, 'FEMALE');
  // Hard rule 4: every date on the wire reads dd-mm-yyyy. ISO is still accepted
  // on the way in while the four surfaces catch up, so both are sent here.
  s.check('an ISO dob comes back dd-mm-yyyy', page12?.data?.dob, '18-03-1994');
  s.check('and dd-mm-yyyy is accepted too',
    (await patch({ dob: '02-07-1991' }))?.data?.dob, '02-07-1991');
  await patch({ dob: '31-02-1991' }, 400);

  s.section('page 13 — personal information');
  const page13 = await patch({
    addressLine: '44 Lake View Road',
    city: 'Pune',
    state: 'Maharashtra',
    pincode: '411001',
    country: 'India',
  });
  s.check('address stored', page13?.data?.addressLine, '44 Lake View Road');

  s.section('page 14 — professional details, which is where bio lives');
  const page14 = await patch({
    experienceYears: 6,
    // The page-16 radio (client, 02-12-2026), saved with the professional step.
    experienceOption: 'PT_SP_1Y_PLUS',
    qualification: 'RYT-500',
    institute: 'Yoga Vidya',
    clientsTrainedBand: '26-50',
    bio: 'Six years teaching hatha and prenatal yoga in customers homes.',
  });
  s.check('experience stored as an int', page14?.data?.experienceYears, 6);
  s.check('bio clears its blocker', page14?.data?.onboarding?.missingProfileFields, ['specialisations']);

  s.section('page 15 — specialisation');
  const page15 = await patch({ specialisations: ['Hatha Yoga', 'Prenatal Yoga'] });
  s.check('the profile half of the gate is clear', page15?.data?.onboarding?.missingProfileFields, []);

  s.section('page 16 — the required documents, plus the two the pick demands');
  for (const docType of [...REQUIRED_DOCUMENTS, ...OPTIONAL_DOCUMENTS, ...OPTION_CERTIFICATES]) {
    const fields = { docType };
    // The only type with a real expiry; an expired one blocks approval, not
    // submission, so it is set in the future to keep the two gates apart.
    if (docType === 'POLICE_VERIFICATION') fields.expiryDate = day(365);
    const up = await uploadTo('/app/instructor/documents', token, fields);
    s.check(`${docType} accepted`, up.status, 201);
  }
  const afterDocs = await onboarding();
  s.check('no document outstanding', afterDocs?.missingDocuments, []);
  s.check('every must-verify one is still unverified', afterDocs?.unverifiedDocuments.length > 0, true);
  s.check('and none is expired', afterDocs?.expiredDocuments, []);
  s.check('uploading the documents is not itself registration', afterDocs?.registered, false);

  s.section('page 18 — service areas');
  const page18 = await patch({
    serviceLocality: 'Koregaon Park',
    travelRadiusKm: 12,
  });
  s.check('radius stored', page18?.data?.travelRadiusKm, 12);
  // Session location went on 20-11-2026 (client): home-service only, every
  // trainer travels to the customer. Page 18 keeps locality + radius only, and
  // the old field must now be refused outright.
  await patch({ sessionFormats: ['CUSTOMER_HOME'] }, 400);

  s.section('page 20 — payout');
  await s.call(
    'PUT',
    '/app/instructor/bank-account',
    { payoutMethod: 'UPI', upiId: 'registration.smoke@hdfc' },
    200,
    'instructor',
  );
}
