/**
 * Mints **real** Firebase ID tokens for `smoke-firebase-auth.mjs`.
 *
 * A phone sign-in cannot be driven from a script — it needs a handset, Play
 * Integrity and an SMS. What *can* be done is mint a custom token with the
 * service account and exchange it with Identity Toolkit for a genuine ID
 * token: same project, same Google signing key, same `kid`.
 *
 * That token is worth more than a hand-rolled one. It fails the verifier on
 * exactly one claim — `sign_in_provider` is `custom`, not `phone` — so if the
 * suite sees *that* refusal and not the generic one, every earlier step
 * passed for real: the key fetch, the `kid` lookup, the RSA signature, the
 * audience and the issuer. A fake token can only ever prove the rejections.
 */
import { createSign } from 'node:crypto';
import { readFileSync } from 'node:fs';

const ENV_PATH = new URL('../.env', import.meta.url);

function env() {
  const parsed = {};
  for (const rawLine of readFileSync(ENV_PATH, 'utf8').split('\n')) {
    const m = /^([A-Z0-9_]+)=(.*)$/.exec(rawLine.replace(/\r$/, ''));
    if (!m) continue;
    let value = m[2];
    if (value.startsWith('"') && value.endsWith('"')) value = value.slice(1, -1);
    parsed[m[1]] = value;
  }
  return parsed;
}

const b64url = (value) => Buffer.from(value).toString('base64url');

function sign(payload, privateKey) {
  const unsigned = `${b64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }))}.${b64url(
    JSON.stringify(payload),
  )}`;
  const signature = createSign('RSA-SHA256')
    .update(unsigned)
    .sign(privateKey, 'base64url');
  return `${unsigned}.${signature}`;
}

/**
 * A genuine, Google-signed ID token for this project. Null when the project
 * is not configured or Identity Toolkit refuses — the suite then skips the
 * assertions that need one rather than reporting a false failure.
 */
export async function realIdToken(uid = `smoke-${Date.now()}`) {
  const config = env();
  const clientEmail = config.FIREBASE_CLIENT_EMAIL;
  const privateKey = (config.FIREBASE_PRIVATE_KEY ?? '').replace(/\\n/g, '\n');
  const apiKey = config.FIREBASE_WEB_API_KEY;

  if (!clientEmail || !privateKey || !apiKey) return null;

  const now = Math.floor(Date.now() / 1000);
  const customToken = sign(
    {
      iss: clientEmail,
      sub: clientEmail,
      aud: 'https://identitytoolkit.googleapis.com/google.identity.identitytoolkit.v1.IdentityToolkit',
      iat: now,
      exp: now + 3600,
      uid,
    },
    privateKey,
  );

  const response = await fetch(
    `https://identitytoolkit.googleapis.com/v1/accounts:signInWithCustomToken?key=${apiKey}`,
    {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ token: customToken, returnSecureToken: true }),
    },
  );

  if (!response.ok) {
    console.log(
      `      (no real token: identitytoolkit ${response.status} ${(await response.text()).slice(0, 160)})`,
    );
    return null;
  }

  const { idToken } = await response.json();
  return { idToken, uid };
}

/** A structurally valid token this backend must refuse. `kid` is unknown to
 *  Google, so it cannot get past the key lookup however well it is formed. */
export function forgedIdToken(claims = {}) {
  const now = Math.floor(Date.now() / 1000);
  const header = b64url(JSON.stringify({ alg: 'RS256', kid: 'not-a-google-kid' }));
  const body = b64url(
    JSON.stringify({
      aud: env().FIREBASE_PROJECT_ID,
      iss: `https://securetoken.google.com/${env().FIREBASE_PROJECT_ID}`,
      sub: 'forged-uid',
      iat: now,
      exp: now + 3600,
      phone_number: '+919876500000',
      firebase: { sign_in_provider: 'phone' },
      ...claims,
    }),
  );
  return `${header}.${body}.${b64url('not-a-signature')}`;
}

/** The `alg: none` forgery, which must never be accepted. */
export function unsignedIdToken() {
  const now = Math.floor(Date.now() / 1000);
  return [
    b64url(JSON.stringify({ alg: 'none', kid: 'whatever' })),
    b64url(
      JSON.stringify({
        aud: env().FIREBASE_PROJECT_ID,
        iss: `https://securetoken.google.com/${env().FIREBASE_PROJECT_ID}`,
        sub: 'forged-uid',
        iat: now,
        exp: now + 3600,
        phone_number: '+919876500001',
        firebase: { sign_in_provider: 'phone' },
      }),
    ),
    '',
  ].join('.');
}
