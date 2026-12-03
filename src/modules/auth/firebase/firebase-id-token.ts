import { createVerify } from 'node:crypto';
import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { EnvVars } from '../../../config/env.validation';
import { ErrorCode } from '../../../common/errors/error-codes';
import { GooglePublicKeys } from './google-public-keys';

/** The claims this backend reads. Firebase sends many more. */
interface IdTokenClaims {
  aud?: string;
  iss?: string;
  sub?: string;
  exp?: number;
  iat?: number;
  auth_time?: number;
  phone_number?: string;
  firebase?: { sign_in_provider?: string };
}

/** What a verified Firebase phone sign-in proves. */
export interface VerifiedPhone {
  /** Indian 10-digit, as the rest of this backend stores a mobile. */
  mobile: string;
  /** Firebase's own uid — logged, never stored as identity. */
  firebaseUid: string;
}

/**
 * Verifies a Firebase ID token locally: signature, issuer, audience, expiry,
 * and that the person actually signed in **by phone**.
 *
 * Done by hand rather than with `firebase-admin` for the same reason as
 * `FcmPushSender` — the SDK is a large tree for what is a JWT check against
 * one cached key document. Every check below is one the SDK performs, and
 * dropping any of them makes the route forgeable, so none is skipped:
 *
 * - **alg must be RS256.** Accepting `none`, or an HMAC alg verified with a
 *   public key as the secret, is the classic JWT forgery.
 * - **aud and iss must name this project**, or a token minted by any other
 *   Firebase project in the world signs people in here.
 * - **exp, iat and auth_time** bound replay.
 * - **sign_in_provider must be `phone`.** Firebase will happily issue a token
 *   for an anonymous or email sign-in; neither proves a mobile number.
 */
@Injectable()
export class FirebaseIdTokenVerifier {
  constructor(
    private readonly config: ConfigService<EnvVars, true>,
    private readonly keys: GooglePublicKeys,
  ) {}

  async verify(idToken: string): Promise<VerifiedPhone> {
    const projectId = this.config.get('FIREBASE_PROJECT_ID', { infer: true });

    if (!projectId) {
      throw new UnauthorizedException({
        code: ErrorCode.UNAUTHENTICATED,
        message: 'Firebase sign-in is not configured on this server.',
      });
    }

    const { header, claims, signed, signature } = decode(idToken);

    if (header.alg !== 'RS256' || !header.kid) reject();

    const publicKey = await this.keys.publicKey(header.kid);
    if (!publicKey) reject();

    const signatureOk = createVerify('RSA-SHA256')
      .update(signed)
      .verify(publicKey, signature, 'base64url');

    if (!signatureOk) reject();

    assertClaims(claims, projectId);

    return {
      mobile: toIndianMobile(claims.phone_number!),
      firebaseUid: claims.sub!,
    };
  }
}

function decode(idToken: string) {
  const parts = idToken.split('.');
  if (parts.length !== 3) reject();

  try {
    return {
      header: JSON.parse(
        Buffer.from(parts[0], 'base64url').toString(),
      ) as { alg?: string; kid?: string },
      claims: JSON.parse(
        Buffer.from(parts[1], 'base64url').toString(),
      ) as IdTokenClaims,
      signed: `${parts[0]}.${parts[1]}`,
      signature: parts[2],
    };
  } catch {
    return reject();
  }
}

function assertClaims(claims: IdTokenClaims, projectId: string): void {
  const now = Math.floor(Date.now() / 1000);
  // 60s of slack, because the handset's clock is not this server's.
  const skew = 60;

  if (claims.aud !== projectId) reject();
  if (claims.iss !== `https://securetoken.google.com/${projectId}`) reject();
  if (!claims.sub) reject();
  if (!claims.exp || claims.exp <= now - skew) reject('This sign-in expired.');
  if (!claims.iat || claims.iat > now + skew) reject();
  if (claims.auth_time && claims.auth_time > now + skew) reject();

  if (claims.firebase?.sign_in_provider !== 'phone') {
    reject('That sign-in did not verify a mobile number.');
  }

  if (!claims.phone_number) reject();
}

/**
 * `+919876543210` -> `9876543210`. The rest of this backend stores and
 * compares the last ten digits (`MOBILE_PATTERN`), so the country code is
 * dropped here rather than leaking a second mobile format into the database.
 */
function toIndianMobile(phoneNumber: string): string {
  const digits = phoneNumber.replace(/\D/g, '').slice(-10);
  if (!/^[6-9]\d{9}$/.test(digits)) {
    reject('Only Indian mobile numbers can sign in.');
  }
  return digits;
}

/** Never says which check failed — that only helps someone forging tokens. */
function reject(message = 'This sign-in could not be verified.'): never {
  throw new UnauthorizedException({
    code: ErrorCode.TOKEN_INVALID,
    message,
  });
}
