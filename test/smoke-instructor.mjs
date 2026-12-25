/**
 * End-to-end smoke test for teacher onboarding and KYC, against the real
 * server, the real database and the real storage port.
 *
 * What it proves: an applicant can now go from "never seen before" to an
 * `APPROVED`, KYC-verified teacher entirely through the API, and that the
 * gates refuse at every point they should. Before this module there were no
 * instructor endpoints at all — `InstructorProfile` rows had to be inserted by
 * hand, which is why `assignment`'s "KYC verified" filter could never pass on
 * real data.
 *
 *  * Needs: the server on :3000 in development (for `devCode`) and a seeded
 * database (for the super-admin role). The admin half mints a throwaway admin
 * and deletes it again, so no credentials have to be shared — see
 * `admin-fixture.mjs`.
 */
import { auditedActionCount, withTemporaryAdmin } from './admin-fixture.mjs';
import { checkAdminReview } from './instructor-admin-checks.mjs';
import { call, check, done, setToken, upload } from './instructor-smoke-client.mjs';
import { signRules } from './signature-fixture.mjs';

const mobile = '9' + String(Date.now()).slice(-9);

// ------------------------------------------------------------- 1. applicant
console.log('\n--- OTP login, brand-new mobile ---');
const send = await call('POST', '/auth/otp/send', { mobile });
const devCode = send?.data?.devCode;
if (!devCode) {
  console.error('no devCode — NODE_ENV must be development for this test');
  process.exit(1);
}
const verify = await call('POST', '/auth/otp/verify', { mobile, code: devCode });
let token = verify?.data?.accessToken ?? '';
setToken(token);
check('got an access token', token.length > 20, true);

// A fresh account holds only CUSTOMER, so the instructor routes are closed.
console.log('\n--- before applying: instructor routes are shut ---');
await call('GET', '/app/instructor/profile', null, 403);

// --------------------------------------------------------------- 2. apply
console.log('\n--- apply: creates the profile and grants the role ---');
const applied = await call(
  'POST',
  '/app/instructor/apply',
  { name: 'Smoke Teacher', gender: 'FEMALE', experienceYears: 6 },
  201,
);
check('stage starts at APPLIED', applied?.data?.onboarding?.stage, 'APPLIED');
check('progress starts at 0', applied?.data?.onboarding?.progressPercent, 0);
check('cannot submit yet', applied?.data?.onboarding?.canSubmit, false);
check(
  'every required document is listed as missing',
  applied?.data?.onboarding?.missingDocuments?.length,
  // Five since 10-12-2026: police verification became optional.
  5,
);
await call('POST', '/app/instructor/apply', { name: 'Twice' }, 409);

// The role is on the old token; re-login to pick it up.
const send2 = await call('POST', '/auth/otp/send', { mobile });
const verify2 = await call('POST', '/auth/otp/verify', {
  mobile,
  code: send2?.data?.devCode,
});
token = verify2?.data?.accessToken ?? '';
setToken(token);
check(
  'token now carries INSTRUCTOR',
  verify2?.data?.user?.roles?.includes('INSTRUCTOR'),
  true,
);

// -------------------------------------------------------------- 3. profile
console.log('\n--- submission is refused while the profile is short ---');
const early = await call('POST', '/app/instructor/submit', null, 400);
check('refused with ONBOARDING_INCOMPLETE', early?.error?.code, 'ONBOARDING_INCOMPLETE');
check('and says why', Array.isArray(early?.error?.details), true);

console.log('\n--- complete the professional profile ---');
await call('PATCH', '/app/instructor/profile', {
  // The page-16 pick, mandatory since 02-12-2026 — it also makes the Personal
  // Trainer certificate a required document, uploaded below.
  experienceOption: 'PT_UPTO_2Y',
  bio: 'Hatha and prenatal yoga, six years in Pune.',
  languages: ['en', 'mr', 'hi'],
  specialisations: ['hatha', 'prenatal'],
  homeBaseLat: 18.5204,
  homeBaseLng: 73.8567,
  travelRadiusKm: 12,
});
// Half a coordinate is refused: a lone latitude scores against longitude 0.
await call('PATCH', '/app/instructor/profile', { homeBaseLat: 19.1 }, 400);

const afterProfile = await call('GET', '/app/instructor/profile');
check('no profile fields missing now', afterProfile?.data?.onboarding?.missingProfileFields, []);
check('still cannot submit — documents and code outstanding', afterProfile?.data?.onboarding?.canSubmit, false);

// ------------------------------------------------------------ 4. documents
console.log('\n--- upload validation ---');
await upload('ID_PROOF', { mime: 'text/html' }, 400);
await upload('ID_PROOF', { bytes: 11 * 1024 * 1024 }, 400);

console.log('\n--- upload the required set ---');
const first = await upload('ID_PROOF');
const idProofId = first?.data?.id;
check('stored as PENDING', first?.data?.verifyStatus, 'PENDING');
check('the storage key never leaves the server', 'fileUrl' in (first?.data ?? {}), false);

for (const type of ['ADDRESS_PROOF', 'PAN', 'BANK_DETAILS', 'YOGA_CERTIFICATION', 'PERSONAL_TRAINER_CERT']) {
  await upload(type);
}
// PHOTO is image-only since the 19-11-2026 upload fixes; the default pdf mime
// is refused, which this loop had not caught up with.
await upload('PHOTO', { mime: 'image/png' });
await upload('POLICE_VERIFICATION', { expiryDate: '2028-01-31' });

const docs = await call('GET', '/app/instructor/documents');
check('eight documents on file', docs?.meta?.count, 8);

// Re-uploading replaces rather than duplicates.
await upload('PHOTO', { mime: 'image/png' });
const afterReplace = await call('GET', '/app/instructor/documents');
check('replacing a document does not duplicate it', afterReplace?.meta?.count, 8);

console.log('\n--- the teacher can fetch a short-lived link to their own file ---');
const link = await call('GET', `/app/instructor/documents/${idProofId}/url`);
check('got a signed URL', typeof link?.data?.url === 'string' && link.data.url.includes('sig='), true);
check('and it expires', link?.data?.expiresInSeconds > 0, true);

const fileRes = await fetch(link?.data?.url?.startsWith('http') ? link.data.url : `http://localhost:3000${link.data.url}`);
check('the signed URL serves the file', fileRes.status, 200);
// Inline since 20-11-2026, and deliberately. `attachment` made the admin
// panel's View button useless — a tab opened on a download closes itself, so
// the reviewer saw it vanish and the file went to Downloads. The XSS that rule
// guarded against needs `text/html` or `image/svg+xml`; neither can get here,
// because `extensionFor` only ever writes .jpg/.png/.webp/.pdf and anything
// else resolves to `application/octet-stream`, which still downloads. The
// `nosniff` header below is what holds the declared type in place.
check('a known type is served inline, so View can show it', fileRes.headers.get('content-disposition'), 'inline');
check('and the type cannot be sniffed past', fileRes.headers.get('x-content-type-options'), 'nosniff');
check('and is not cacheable', fileRes.headers.get('cache-control'), 'no-store, private');

const tampered = await fetch(
  (link.data.url.startsWith('http') ? link.data.url : `http://localhost:3000${link.data.url}`).replace(/sig=.*/, 'sig=deadbeef'),
);
check('a tampered signature is refused', tampered.status, 403);

// ------------------------------------------------------------- 5. submit
console.log('\n--- code of conduct, then submit ---');
const stillBlocked = await call('POST', '/app/instructor/submit', null, 400);
check('blocked on the code of conduct and the signature', stillBlocked?.error?.details?.length, 2);

await call('POST', '/app/instructor/code-of-conduct', null, 200);
const sign = await signRules({ call: (m, p) => call(m, p) }, token);
check('the rules are signed', sign.status, 200);
const submitted = await call('POST', '/app/instructor/submit', null, 200);
check('stage advanced', submitted?.data?.onboarding?.stage, 'DOCUMENTS_SUBMITTED');
check('kyc is pending review', submitted?.data?.kycStatus, 'PENDING');
await call('POST', '/app/instructor/submit', null, 409);

// --------------------------------------------------------------- 6. admin
// A throwaway super-admin, created and deleted by the fixture, so the test
// needs no shared credentials and leaves no account behind.
await withTemporaryAdmin(checkAdminReview);

// Every admin mutation above must be traceable to the person who made it.
check('admin actions written to the audit trail', auditedActionCount() >= 10, true);

// ------------------------------------------------------------------ result
done();
