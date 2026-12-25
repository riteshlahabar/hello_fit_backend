import { createSign } from 'node:crypto';
import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { EnvVars } from '../../../config/env.validation';

/** The OAuth2 token every FCM send carries. */
@Injectable()
export class FcmAccessToken {
  private readonly logger = new Logger('FcmPushSender');

  /** Cached OAuth2 token. FCM issues them for an hour; refreshed at 55 min. */
  private token?: { value: string; expiresAt: number };

  constructor(private readonly config: ConfigService<EnvVars, true>) {}

  /**
   * Mints a Google OAuth2 access token from the service account, by signing a
   * JWT assertion and exchanging it. This is the whole of what
   * `firebase-admin` does for authentication.
   */
  async accessToken(): Promise<string> {
    if (this.token && this.token.expiresAt > Date.now()) {
      return this.token.value;
    }

    const clientEmail = this.config.get('FIREBASE_CLIENT_EMAIL', {
      infer: true,
    });
    const rawKey = this.config.get('FIREBASE_PRIVATE_KEY', { infer: true });

    if (!clientEmail || !rawKey) {
      throw new Error(
        'FIREBASE_CLIENT_EMAIL and FIREBASE_PRIVATE_KEY are required for FCM',
      );
    }

    // A service-account key pasted into .env arrives with literal \n.
    const privateKey = rawKey.replace(/\\n/g, '\n');

    const now = Math.floor(Date.now() / 1000);
    const header = { alg: 'RS256', typ: 'JWT' };
    const claims = {
      iss: clientEmail,
      scope: 'https://www.googleapis.com/auth/firebase.messaging',
      aud: 'https://oauth2.googleapis.com/token',
      iat: now,
      exp: now + 3600,
    };

    const unsigned = `${b64url(JSON.stringify(header))}.${b64url(JSON.stringify(claims))}`;
    const signature = createSign('RSA-SHA256')
      .update(unsigned)
      .sign(privateKey, 'base64url');

    const response = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
        assertion: `${unsigned}.${signature}`,
      }),
    });

    if (!response.ok) {
      throw new Error(
        `token exchange failed: ${response.status} ${(await response.text()).slice(0, 200)}`,
      );
    }

    const json = (await response.json()) as {
      access_token: string;
      expires_in: number;
    };

    this.token = {
      value: json.access_token,
      // Refresh five minutes early so a send never races the expiry.
      expiresAt: Date.now() + (json.expires_in - 300) * 1000,
    };

    this.logger.debug('FCM access token refreshed');
    return this.token.value;
  }
}

function b64url(value: string): string {
  return Buffer.from(value).toString('base64url');
}
