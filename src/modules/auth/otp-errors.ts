import { UnauthorizedException } from '@nestjs/common';
import { ErrorCode } from '../../common/errors/error-codes';
import type { OtpVerifyResult } from './otp.service';

/** The `ok: false` half of `OtpVerifyResult`. */
type OtpFailure = Extract<OtpVerifyResult, { ok: false }>['reason'];

/**
 * Turns a failed OTP check into the refusal the apps switch on.
 *
 * Lifted out of `auth.service.verifyLoginOtp` when the login / register split
 * went in (03-12-2026): that method had a 20-line switch in the middle of it
 * and the file is already past the 200-line rule, so the mapping moved here
 * rather than growing beside the new intent check.
 *
 * NOT_FOUND and MISMATCH deliberately answer the same way — telling a caller
 * that no code was ever issued for a number is telling them the number is not
 * registered, which is what `auth-intent.ts` gates on purpose and nothing else
 * should leak by accident.
 */
export function throwOtpFailure(reason: OtpFailure): never {
  switch (reason) {
    case 'EXPIRED':
      throw new UnauthorizedException({
        code: ErrorCode.OTP_EXPIRED,
        message: 'This code has expired. Please request a new one.',
      });
    case 'ATTEMPTS_EXCEEDED':
      throw new UnauthorizedException({
        code: ErrorCode.OTP_ATTEMPTS_EXCEEDED,
        message: 'Too many incorrect attempts. Please request a new code.',
      });
    default:
      throw new UnauthorizedException({
        code: ErrorCode.OTP_INVALID,
        message: 'Incorrect code.',
      });
  }
}
