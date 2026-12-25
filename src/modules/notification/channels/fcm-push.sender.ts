import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { EnvVars } from '../../../config/env.validation';
import type {
  PushMessage,
  PushSender,
  SendOutcome,
} from './channel.port';
import { FcmAccessToken } from './fcm-access-token';

/**
 * Firebase Cloud Messaging over the **HTTP v1 API**, called with `fetch`.
 *
 * Why not `firebase-admin`: the same reasoning as Razorpay in the payment
 * module — the SDK is a large dependency tree for what is one authenticated
 * POST per message, and this project has kept its dependency surface small on
 * purpose. What the SDK would give us for free is the OAuth token cache and
 * the per-token error mapping, so both are implemented here deliberately
 * rather than skipped.
 *
 * Why HTTP v1 and not the legacy endpoint: the legacy `/fcm/send` API with a
 * server key is shut down. v1 needs a service-account OAuth2 token, which is
 * what `FcmAccessToken` mints.
 *
 * **One HTTP call per token.** FCM v1 removed the multicast endpoint; the SDK's
 * `sendEachForMulticast` is itself a loop. Sends run concurrently, and a
 * realistic fan-out is one to three devices per user.
 */
@Injectable()
export class FcmPushSender implements PushSender {
  readonly name = 'fcm';

  private readonly logger = new Logger(FcmPushSender.name);

  constructor(
    private readonly config: ConfigService<EnvVars, true>,
    private readonly auth: FcmAccessToken,
  ) {}

  async sendToTokens(
    tokens: string[],
    message: PushMessage,
  ): Promise<SendOutcome[]> {
    if (tokens.length === 0) return [];

    const projectId = this.config.get('FIREBASE_PROJECT_ID', { infer: true });
    if (!projectId) {
      return tokens.map(() => ({
        ok: false,
        error: 'FCM is not configured (FIREBASE_PROJECT_ID missing)',
      }));
    }

    let accessToken: string;
    try {
      accessToken = await this.auth.accessToken();
    } catch (error) {
      // A credentials failure is not the token's fault — every outcome is a
      // retryable failure, never a permanent one, or a bad service-account
      // key would wipe every device token in the database.
      const reason = error instanceof Error ? error.message : String(error);
      this.logger.error(`FCM auth failed: ${reason}`);
      return tokens.map(() => ({ ok: false, error: `auth: ${reason}` }));
    }

    const url = `https://fcm.googleapis.com/v1/projects/${projectId}/messages:send`;

    return Promise.all(
      tokens.map((token) => this.sendOne(url, accessToken, token, message)),
    );
  }

  private async sendOne(
    url: string,
    accessToken: string,
    token: string,
    message: PushMessage,
  ): Promise<SendOutcome> {
    // `data` values must be strings — FCM rejects numbers and nested objects.
    const data: Record<string, string> = { ...message.data };
    if (message.deepLink) data.deepLink = message.deepLink;

    const body = {
      message: {
        token,
        notification: { title: message.title, body: message.body },
        data,
        android: {
          priority: message.priority === 'high' ? 'HIGH' : 'NORMAL',
          notification: {
            // Lets the app replace an earlier notification for the same thing
            // rather than stacking five reminders for one session.
            tag: data.deepLink ?? message.title,
          },
        },
        apns: {
          headers: {
            // 10 = deliver immediately; 5 = may be delayed to save battery.
            'apns-priority': message.priority === 'high' ? '10' : '5',
          },
          payload: { aps: { sound: 'default' } },
        },
      },
    };

    try {
      const response = await fetch(url, {
        method: 'POST',
        headers: {
          authorization: `Bearer ${accessToken}`,
          'content-type': 'application/json',
        },
        body: JSON.stringify(body),
      });

      if (response.ok) {
        const json = (await response.json()) as { name?: string };
        return { ok: true, messageId: json.name };
      }

      const text = await response.text();
      return {
        ok: false,
        error: `${response.status} ${text.slice(0, 300)}`,
        permanentFailure: this.isDeadToken(response.status, text),
      };
    } catch (error) {
      // Network-level failure: retryable, and definitely not the token's fault.
      return {
        ok: false,
        error: error instanceof Error ? error.message : String(error),
      };
    }
  }

  /**
   * Distinguishes "this token is gone for good" from "try again later". Getting
   * this wrong in either direction is costly: treating a transient 503 as
   * permanent deletes a live device, and treating `UNREGISTERED` as transient
   * retries a dead token forever and invites throttling.
   *
   * `UNREGISTERED` is the app being uninstalled or the token rotated;
   * `INVALID_ARGUMENT` on a send is a malformed token. 404 is the v1 code for
   * an unregistered token.
   */
  private isDeadToken(status: number, body: string): boolean {
    if (status === 404) return true;
    if (status !== 400) return false;
    return (
      body.includes('UNREGISTERED') ||
      body.includes('INVALID_ARGUMENT') ||
      body.includes('registration-token-not-registered')
    );
  }
}
