import {
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ErrorCode } from '../../../common/errors/error-codes';
import type { EnvVars } from '../../../config/env.validation';

const API = 'https://api.razorpay.com/v1';

/** Razorpay answered with an error. A lost answer is any other error. */
export class RazorpayError extends ServiceUnavailableException {
  constructor(
    readonly httpStatus: number,
    description: string | undefined,
  ) {
    super({
      code: ErrorCode.INTERNAL_ERROR,
      message:
        description ??
        'The payment provider is unavailable. Please try again.',
    });
  }
}

export interface RequestOptions {
  headers?: Record<string, string>;
  /** Gives up waiting. Razorpay may still have done what was asked. */
  timeoutMs?: number;
}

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
    { headers, timeoutMs }: RequestOptions = {},
  ): Promise<Record<string, unknown>> {
    const auth = Buffer.from(`${this.keyId()}:${this.keySecret()}`).toString(
      'base64',
    );

    const response = await fetch(`${API}${path}`, {
      method,
      headers: {
        Authorization: `Basic ${auth}`,
        'Content-Type': 'application/json',
        ...headers,
      },
      ...(timeoutMs ? { signal: AbortSignal.timeout(timeoutMs) } : {}),
      ...(body ? { body: JSON.stringify(body) } : {}),
    });

    const json = (await response.json()) as Record<string, unknown>;

    if (!response.ok) {
      const error = (json.error ?? {}) as Record<string, unknown>;
      this.logger.error(
        `Razorpay ${method} ${path} failed: ${response.status} ${JSON.stringify(error)}`,
      );

      throw new RazorpayError(
        response.status,
        error.description as string | undefined,
      );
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
