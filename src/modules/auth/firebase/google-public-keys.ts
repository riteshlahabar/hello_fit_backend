import { X509Certificate } from 'node:crypto';
import { Injectable, Logger } from '@nestjs/common';

/**
 * Google's public signing certificates for Firebase ID tokens, cached for as
 * long as Google's own `Cache-Control` says.
 *
 * Why not `firebase-admin`: the same reasoning as `FcmPushSender` and the
 * Razorpay client — the SDK is a large dependency tree, and what it does for
 * verification is fetch this one document and cache it. Google rotates these
 * roughly daily, so the cache has to honour `max-age` rather than hold a key
 * forever; getting that wrong fails every login the morning after a rotation.
 */
@Injectable()
export class GooglePublicKeys {
  private readonly logger = new Logger(GooglePublicKeys.name);

  private static readonly URL =
    'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com';

  private cache?: { keys: Map<string, string>; expiresAt: number };

  /** PEM public key for a `kid`, or undefined when Google does not list it. */
  async publicKey(kid: string): Promise<string | undefined> {
    const keys = await this.load();
    return keys.get(kid);
  }

  private async load(): Promise<Map<string, string>> {
    if (this.cache && this.cache.expiresAt > Date.now()) return this.cache.keys;

    const response = await fetch(GooglePublicKeys.URL);

    if (!response.ok) {
      // A stale cache beats refusing every login while Google is unreachable.
      if (this.cache) {
        this.logger.warn(
          `Key refresh failed (${response.status}); using the expired cache`,
        );
        return this.cache.keys;
      }
      throw new Error(`Google key fetch failed: ${response.status}`);
    }

    const certificates = (await response.json()) as Record<string, string>;
    const keys = new Map<string, string>();

    for (const [kid, pem] of Object.entries(certificates)) {
      keys.set(kid, new X509Certificate(pem).publicKey.export({
        type: 'spki',
        format: 'pem',
      }) as string);
    }

    this.cache = { keys, expiresAt: Date.now() + maxAge(response) };
    this.logger.debug(`Loaded ${keys.size} Google signing keys`);

    return keys;
  }
}

/** `max-age` off the response, in ms. One hour when the header is missing. */
function maxAge(response: Response): number {
  const header = response.headers.get('cache-control') ?? '';
  const match = /max-age=(\d+)/.exec(header);
  const seconds = match ? Number(match[1]) : 3600;

  // Refresh five minutes early so a login never races the expiry.
  return Math.max(seconds - 300, 60) * 1000;
}
