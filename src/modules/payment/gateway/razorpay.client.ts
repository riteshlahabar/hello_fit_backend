import {
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ErrorCode } from '../../../common/errors/error-codes';
import type { EnvVars } from '../../../config/env.validation';

const API = 'https://api.razorpay.com/v1';

/** The authenticated HTTP call to Razorpay, and the keys it needs. */
@Injectable()
export class RazorpayClient {
  // Still the context these lines were always logged under.
  private readonly logger = new Logger('RazorpayGateway');

  constructor(private readonly config: ConfigService<EnvVars, true>) {}

  async request(
    method: 'GET' | 'POST',
    path: string,
    body?: unknown,
  ): Promise<Record<string, unknown>> {
    const auth = Buffer.from(`${this.keyId()}:${this.keySecret()}`).toString(
      'base64',
    );

    const response = await fetch(`${API}${path}`, {
      method,
      headers: {
        Authorization: `Basic ${auth}`,
        'Content-Type': 'application/json',
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });

    const json = (await response.json()) as Record<string, unknown>;

    if (!response.ok) {
      const error = (json.error ?? {}) as Record<string, unknown>;
      this.logger.error(
        `Razorpay ${method} ${path} failed: ${response.status} ${JSON.stringify(error)}`,
      );

      throw new ServiceUnavailableException({
        code: ErrorCode.INTERNAL_ERROR,
        message:
          (error.description as string) ??
          'The payment provider is unavailable. Please try again.',
      });
    }

    return json;
  }

  keyId(): string {
    const value = this.config.get('RAZORPAY_KEY_ID', { infer: true });
    if (!value) throw this.notConfigured();
    return value;
  }

  keySecret(): string {
    const value = this.config.get('RAZORPAY_KEY_SECRET', { infer: true });
    if (!value) throw this.notConfigured();
    return value;
  }

  private notConfigured() {
    return new ServiceUnavailableException({
      code: ErrorCode.INTERNAL_ERROR,
      message: 'Online payments are not configured on this environment',
    });
  }
}
