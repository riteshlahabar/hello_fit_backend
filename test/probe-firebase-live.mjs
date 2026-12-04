/**
 * Which check does `POST /auth/firebase/verify` fail on, on a given box?
 *
 * `reject()` is deliberately opaque, so a refusal from a handset says nothing.
 * This mints a genuine Google-signed token for this project (same key, same
 * `kid`, same `aud`/`iss` as the app's own token — only `sign_in_provider`
 * differs) and reads the message back:
 *
 * - "did not verify a mobile number" -> key fetch, RSA, aud, iss, clock all
 *   PASSED on that box. The verifier is healthy.
 * - "could not be verified"          -> it fails BEFORE the phone claim:
 *   wrong FIREBASE_PROJECT_ID, or it cannot reach Google's key document.
 *
 *   SMOKE_BASE_URL=https://hellofit.turnkeyinfotech.live/api/v1 \
 *     node test/probe-firebase-live.mjs
 */
import { realIdToken } from './firebase-token-fixture.mjs';

const BASE = process.env.SMOKE_BASE_URL ?? 'http://localhost:3000/api/v1';

const real = await realIdToken();
if (!real) {
  console.log('FAIL  could not mint a token — check FIREBASE_* in .env');
  process.exit(1);
}

const claims = JSON.parse(
  Buffer.from(real.idToken.split('.')[1], 'base64url').toString(),
);
const header = JSON.parse(
  Buffer.from(real.idToken.split('.')[0], 'base64url').toString(),
);

console.log(`base   ${BASE}`);
console.log(`kid    ${header.kid}`);
console.log(`aud    ${claims.aud}`);
console.log(`iss    ${claims.iss}`);
console.log(`iat    ${claims.iat}  (now ${Math.floor(Date.now() / 1000)})`);

const res = await fetch(`${BASE}/auth/firebase/verify`, {
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ idToken: real.idToken }),
});
const body = await res.json();

console.log(`HTTP   ${res.status}`);
console.log(`code   ${body?.error?.code ?? '-'}`);
console.log(`msg    ${body?.error?.message ?? JSON.stringify(body)}`);

const message = body?.error?.message ?? '';
console.log(
  message.includes('mobile number')
    ? 'OK    verifier healthy — keys, signature, aud, iss, clock all passed'
    : 'FAIL  refused before the phone claim — project id or key fetch',
);
