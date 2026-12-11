import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NodeEnv, type EnvVars } from '../../config/env.validation';

/** Which OTP the app runs for a number. */
export type OtpChannel = 'firebase' | 'server';

/**
 * Test numbers that skip Firebase (client, 11-12-2026).
 *
 * A number listed in `OTP_TEST_NUMBERS` is told to use the backend's own
 * `otp/send` + `otp/verify`, which outside production always issue
 * `DEV_FIXED_OTP` (123456). Every other number keeps the Firebase SMS.
 *
 * **Never in production**: there the list is ignored and every number goes to
 * Firebase, so a leaked `.env` line cannot become a sign-in-as-anyone door.
 */
@Injectable()
export class OtpTestNumbers {
  private readonly numbers: ReadonlySet<string>;
  private readonly enabled: boolean;

  constructor(config: ConfigService<EnvVars, true>) {
    this.enabled =
      config.get('NODE_ENV', { infer: true }) !== NodeEnv.Production;
    this.numbers = parseNumbers(
      config.get('OTP_TEST_NUMBERS', { infer: true }) ?? '',
    );
  }

  channelFor(mobile: string): OtpChannel {
    return this.enabled && this.numbers.has(mobile) ? 'server' : 'firebase';
  }
}

/** `"98..., 97..."` -> the set of 10-digit numbers, last 10 digits each. */
export function parseNumbers(raw: string): ReadonlySet<string> {
  return new Set(
    raw
      .split(',')
      .map((n) => n.replace(/\D/g, '').slice(-10))
      .filter((n) => n.length === 10),
  );
}
