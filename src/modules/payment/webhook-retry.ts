import { HttpException } from '@nestjs/common';

/**
 * Razorpay delivers a refused event again for 24 hours, further and further
 * apart, and **switches the whole webhook off** if it is still refused then.
 * Eight tries outlast a restart or a busy database and stay well short of that.
 */
const MAX_ATTEMPTS = 8;

/**
 * Whether to stop asking for an event that could not be processed. The stored
 * row keeps the error, for someone to look at.
 *
 * Our own refusal ("already paid") is the same however often it is asked;
 * anything else may pass the next time.
 */
export const willNeverSucceed = (error: unknown, attempts: number): boolean =>
  (error instanceof HttpException && error.getStatus() < 500) ||
  attempts >= MAX_ATTEMPTS;
