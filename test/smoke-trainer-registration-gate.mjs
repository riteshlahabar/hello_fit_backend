/**
 * Registration is finished by the wizard, not by the OTP (client, 02-12-2026).
 *
 * *"when trainer register then after completion of all task upto document
 * uploading then registration done, not previously."* Verifying an OTP in the
 * trainer app creates the account and an unnamed `instructor_profiles` stub
 * (27-11-2026), and that stub used to count as a trainer immediately: it stood
 * in the admin trainer list and in every trainer count with nothing in it.
 *
 * `smoke-trainer-registration` walks the whole wizard and asserts the flag
 * flips on `POST submit`. This suite is the other half — what a **half**
 * registration may and may not do:
 *   - the session says not registered, however many times they sign in;
 *   - what they typed survives, because they resume where they left off;
 *   - the admin trainer list does not show them until registration finishes.
 *
 * Run: `npm run smoke:trainer-registration-gate` (needs NODE_ENV=development).
 */
import { smoke, randomMobile } from './smoke-harness.mjs';

const s = smoke();
const mobile = randomMobile();

/** The trainer app's own sign-in: OTP with `role: INSTRUCTOR`. */
async function signIn() {
  const sent = await s.call('POST', '/auth/otp/send', { mobile }, 200, 'none');
  const code = sent?.data?.devCode;

  if (!code) {
    console.error('no devCode — NODE_ENV must be development for this test');
    process.exit(1);
  }

  const verified = await s.call(
    'POST',
    '/auth/otp/verify',
    { mobile, code, role: 'INSTRUCTOR' },
    200,
    'none',
  );
  s.setToken('instructor', verified?.data?.accessToken);
  return verified?.data?.user;
}

const profile = async () =>
  (await s.call('GET', '/app/instructor/profile', undefined, 200, 'instructor'))
    ?.data;

s.section('the OTP alone does not register a trainer');
const first = await signIn();
s.check('the stub profile exists', first?.hasInstructorProfile, true);
s.check('but the session says not registered', first?.instructorRegistered, false);

const stub = await profile();
s.check('the profile agrees', stub?.onboarding?.registered, false);
s.check('and carries no registration date', stub?.onboarding?.registeredAt, null);
s.check('the stub is unnamed', stub?.name, '');

s.section('a half-finished wizard is kept, so the applicant resumes');
await s.call(
  'PATCH',
  '/app/instructor/profile',
  { name: 'Half Done Trainer', dob: '18-03-1994' },
  200,
  'instructor',
);

const second = await signIn();
s.check('signing in again still says not registered', second?.instructorRegistered, false);

const resumed = await profile();
s.check('what was typed survived', resumed?.name, 'Half Done Trainer');
s.check('the date reads dd-mm-yyyy', resumed?.dob, '18-03-1994');
s.check('documents are still outstanding', resumed?.onboarding?.missingDocuments?.length > 0, true);
s.check('so submission is still refused', resumed?.onboarding?.canSubmit, false);

s.section('the admin trainer list does not show an unfinished registration');
await s.withAdmin(async () => {
  const hidden = await s.call('GET', `/admin/instructors?q=${mobile}`, undefined, 200);
  s.check('no row for this mobile', hidden?.data?.length, 0);
});

s.section('once registration finishes, the same row is listed');
// `POST submit` is what stamps this — proven end to end by
// `smoke-trainer-registration`. Stamped here directly so this suite tests the
// read side (who is listed) without re-walking seven screens and six uploads.
await s.cleanup(async (db) => {
  await db.instructorProfile.updateMany({
    where: { user: { mobile } },
    data: { registeredAt: new Date() },
  });
});

const after = await profile();
s.check('the profile now reads registered', after?.onboarding?.registered, true);
s.check(
  'registeredAt is dd-mm-yyyy HH:mm:ss',
  /^\d{2}-\d{2}-\d{4} \d{2}:\d{2}:\d{2}$/.test(after?.onboarding?.registeredAt ?? ''),
  true,
);

const third = await signIn();
s.check('and so does the session', third?.instructorRegistered, true);

await s.withAdmin(async () => {
  const listed = await s.call('GET', `/admin/instructors?q=${mobile}`, undefined, 200);
  s.check('exactly one row now', listed?.data?.length, 1);
  s.check('and it is this trainer', listed?.data?.[0]?.name, 'Half Done Trainer');
});

s.section('the routes are shut without a token');
await s.noToken('GET', '/app/instructor/profile');

await s.cleanup(async (db) => {
  const user = await db.user.findUnique({ where: { mobile } });
  if (user) await db.user.delete({ where: { id: user.id } });
});

s.done();
