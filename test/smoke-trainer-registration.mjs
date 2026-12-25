/**
 * Registration, end to end, as the trainer app walks it: the wizard in the
 * app's own order (12 → 13 → 14 → 15 → 16 → 18 → 20 → 21), asserting the
 * blocker list shrinks to nothing on the way.
 *
 * `smoke-trainer-profile` and `smoke-trainer-documents` test the pieces — the
 * columns round-trip, a file reaches storage. Neither answers the question the
 * client asked: **can a trainer who fills in every screen get submitted?**
 * That is a property of the gate, which broke twice on 19-11-2026 in ways a
 * green build could not show.
 *
 * Run: `npm run smoke:trainer-registration` (needs NODE_ENV=development).
 */
import { smoke } from './smoke-harness.mjs';
import { signRules } from './signature-fixture.mjs';
import { REQUIRED_DOCUMENTS, walkWizard } from './trainer-registration-wizard.mjs';

const s = smoke();
const { mobile } = await s.loginCustomer();

const onboarding = async () =>
  (await s.call('GET', '/app/instructor/profile', undefined, 200, 'instructor'))
    ?.data?.onboarding;

s.section('a customer applies, and that is what grants INSTRUCTOR');
const applied = await s.call(
  'POST',
  '/app/instructor/apply',
  { name: 'Registration Smoke', gender: 'FEMALE', experienceYears: 4 },
  201,
  'customer',
);
s.check('the application opens at APPLIED', applied?.data?.onboarding?.stage, 'APPLIED');
s.check('and at 0%', applied?.data?.onboarding?.progressPercent, 0);
s.check('nothing is submittable yet', applied?.data?.onboarding?.canSubmit, false);

s.section('applying twice is a conflict, not a second profile');
const again = await s.call('POST', '/app/instructor/apply', { name: 'Twice' }, 409, 'customer');
s.check('and says why', s.errorCode(again), 'APPLICATION_EXISTS');

s.section('the customer token cannot read the application it just created');
// The role is minted at OTP verify, so the old token predates INSTRUCTOR.
await s.call('GET', '/app/instructor/profile', undefined, 403, 'customer');

const sent = await s.call('POST', '/auth/otp/send', { mobile }, 200, 'none');
const verified = await s.call(
  'POST',
  '/auth/otp/verify',
  { mobile, code: sent?.data?.devCode },
  200,
  'none',
);
const token = verified?.data?.accessToken;
s.setToken('instructor', token);
s.check('re-login carries INSTRUCTOR', verified?.data?.user?.roles?.includes('INSTRUCTOR'), true);

s.section('the gate on a fresh application asks for exactly three things');
const fresh = await onboarding();
s.check('name came from apply, so only bio and specialisations are missing',
  fresh?.missingProfileFields, ['bio', 'specialisations', 'experience']);
// Client, 19-11-2026: languages and homeBase were dropped from the gate —
// neither has a screen in the 74-page pack, so demanding them was unpassable.
s.check('languages is no longer demanded', fresh?.missingProfileFields.includes('languages'), false);
s.check('homeBase is no longer demanded', fresh?.missingProfileFields.includes('homeBase'), false);
s.check('all five required documents are outstanding', fresh?.missingDocuments, REQUIRED_DOCUMENTS);
s.check('the code of conduct is outstanding', fresh?.codeOfConductAccepted, false);
// Client, 02-12-2026: registration is not the OTP — it finishes here, at the
// end of the wizard. `smoke-trainer-registration-gate` holds the other half.
s.check('and nobody is registered yet', fresh?.registered, false);

await walkWizard(s, token, onboarding);

s.section('submit is refused until the code of conduct is accepted and the rules signed');
const early = await s.call('POST', '/app/instructor/submit', undefined, 400, 'instructor');
s.check('refusal is the onboarding code', s.errorCode(early), 'ONBOARDING_INCOMPLETE');
const beforeTick = await onboarding();
s.check('only the last page is left', beforeTick?.blockedBy,
  ['Accept the code of conduct', 'Sign the Rules & Regulations']);

const accepted = await s.call('POST', '/app/instructor/code-of-conduct', undefined, 200, 'instructor');
s.check('acceptedAt is dd-mm-yyyy HH:mm:ss',
  /^\d{2}-\d{2}-\d{4} \d{2}:\d{2}:\d{2}$/.test(accepted?.data?.acceptedAt ?? ''), true);
s.check('the rules are signed', (await signRules(s, token)).status, 200);

const ready = await onboarding();
s.check('nothing blocks submission now', ready?.blockedBy, []);
s.check('canSubmit flipped', ready?.canSubmit, true);

s.section('submit moves the application on');
const submitted = await s.call('POST', '/app/instructor/submit', undefined, 200, 'instructor');
s.check('stage advanced', submitted?.data?.onboarding?.stage, 'DOCUMENTS_SUBMITTED');
s.check('progress moved off zero', submitted?.data?.onboarding?.progressPercent > 0, true);
s.check('kyc is pending a reviewer', submitted?.data?.kycStatus, 'PENDING');
s.check('registration is done, and only now', submitted?.data?.onboarding?.registered, true);
s.check(
  'registeredAt is dd-mm-yyyy HH:mm:ss',
  /^\d{2}-\d{2}-\d{4} \d{2}:\d{2}:\d{2}$/.test(
    submitted?.data?.onboarding?.registeredAt ?? '',
  ),
  true,
);

s.section('submitting twice is refused');
const twice = await s.call('POST', '/app/instructor/submit', undefined, 409, 'instructor');
s.check('stage is locked', s.errorCode(twice), 'ONBOARDING_STAGE_LOCKED');

s.section('page 22 — the status card reads off the same payload');
const status = await onboarding();
s.check('stage', status?.stage, 'DOCUMENTS_SUBMITTED');
s.check('the applicant is told what the reviewer owes them',
  status?.unverifiedDocuments.length > 0, true);

s.section('page 23 — the preview carries no price: admin sets every price');
const preview = await s.call('GET', '/app/instructor/profile', undefined, 200, 'instructor');
s.check('no price field on the trainer profile',
  Object.keys(preview?.data ?? {}).some((k) => /price|rate|fee|amount/i.test(k)), false);

s.section('the routes are shut without a token');
await s.noToken('GET', '/app/instructor/profile');
await s.noToken('PATCH', '/app/instructor/profile', { name: 'x' });
await s.noToken('POST', '/app/instructor/submit');
await s.noToken('POST', '/app/instructor/code-of-conduct');

await s.cleanup(async (db) => {
  const user = await db.user.findUnique({ where: { mobile } });
  if (user) await db.user.delete({ where: { id: user.id } });
});

s.done();
