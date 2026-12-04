/**
 * `POST /auth/firebase/verify` — the Firebase sign-in door (client,
 * 03-12-2026).
 *
 * Almost every assertion here is a **refusal**, and that is the point: the
 * route turns a token into a session, so the only thing worth testing hard is
 * which tokens it declines. A real phone sign-in needs a handset, Play
 * Integrity and an SMS, so the happy path is a manual device test — but a
 * genuine Google-signed token (minted via custom-token exchange) proves every
 * step of verification except the phone claim itself.
 *
 * **The route is throttled at 10/min per IP**, so the suite spends its calls
 * deliberately: exactly ten, then an eleventh that asserts the throttle. Add
 * an assertion here and the one after it starts failing with RATE_LIMITED.
 */
import { smoke } from './smoke-harness.mjs';
import {
  forgedIdToken,
  realIdToken,
  unsignedIdToken,
} from './firebase-token-fixture.mjs';

const s = smoke();
const PATH = '/auth/firebase/verify';
const now = () => Math.floor(Date.now() / 1000);

const post = (body, expect) => s.call('POST', PATH, body, expect, 'none');

// The real token is fetched first so the call budget below is the same
// whether or not Identity Toolkit hands one over.
const real = await realIdToken();

s.section('validation — nothing reaches the verifier');
await post({}, 400); // 1
await post({ idToken: 'abc', role: 'WIZARD' }, 400); // 2

s.section('a mobile in the body cannot override the token');
// The DTO has no `mobile`, so the global whitelisting pipe must drop it — a
// body that could name the number would be a sign-in-as-anyone hole.
const injected = await post({ idToken: forgedIdToken(), mobile: '9876543210' }, 400); // 3
s.check('extra mobile rejected', s.errorCode(injected), 'VALIDATION_FAILED');

s.section('malformed and forged tokens');
const cases = [
  ['not a JWT', 'a.b'], // 4
  ['alg:none', unsignedIdToken()], // 5
  ['unknown kid', forgedIdToken()], // 6
  ['expired', forgedIdToken({ exp: now() - 7200 })], // 7
  ['wrong aud', forgedIdToken({ aud: 'some-other-project' })], // 8
  ['wrong iss', forgedIdToken({ iss: 'https://evil.example.com/' })], // 9
];

for (const [label, idToken] of cases) {
  const body = await post({ idToken }, 401);
  s.check(`${label} refused`, s.errorCode(body), 'TOKEN_INVALID');
}

s.section('a genuine Google-signed token');
if (real) {
  const answer = await post({ idToken: real.idToken }, 401); // 10

  // The telling assertion. This token carries a real Google `kid`, a real RSA
  // signature, the right aud and the right iss — so reaching the provider
  // check means every one of those passed. A *generic* refusal here would
  // mean verification fell over earlier and the route only looks safe.
  s.check(
    'past signature, aud and iss — refused on the phone claim',
    answer?.error?.message ?? answer?.message,
    'That sign-in did not verify a mobile number.',
  );
} else {
  await post({ idToken: forgedIdToken({ sub: 'filler' }) }, 401); // 10
  console.log(
    '      SKIPPED — Identity Toolkit would not mint one.\n' +
      '      Enable Authentication -> Sign-in method -> Phone in the Firebase\n' +
      '      console, then re-run. Until then the signature path is unproven.',
  );
}

s.section('the throttle');
const throttled = await post({ idToken: forgedIdToken() }, 429); // 11
s.check('11th call in a minute refused', s.errorCode(throttled), 'RATE_LIMITED');

s.section('the two-door check — its own route now');
// Firebase sends the SMS, so the apps can no longer learn "not registered
// yet" from otp/send. This route answers the same question without issuing
// anything, and must refuse identically or the two doors drift.
const CHECK = '/auth/mobile/check';
const unknown = s.randomMobile();

const loginUnknown = await s.call(
  'POST',
  CHECK,
  { mobile: unknown, role: 'INSTRUCTOR', intent: 'LOGIN' },
  404,
  'none',
);
s.check('LOGIN on an unknown number refused', s.errorCode(loginUnknown), 'ACCOUNT_NOT_REGISTERED');

const registerUnknown = await s.call(
  'POST',
  CHECK,
  { mobile: unknown, role: 'INSTRUCTOR', intent: 'REGISTER' },
  200,
  'none',
);
s.check('REGISTER on an unknown number allowed', registerUnknown?.data?.ok, true);

await s.call('POST', CHECK, { mobile: '123' }, 400, 'none');

s.section('the OTP door still works');
const otp = await s.loginCustomer();
s.check('OTP sign-in still returns a user', typeof otp.user?.id, 'string');
await s.cleanup((db) => db.user.deleteMany({ where: { id: otp.user.id } }));

s.done();
