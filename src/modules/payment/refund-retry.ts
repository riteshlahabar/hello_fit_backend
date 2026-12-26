import type { RefundRetryPolicy } from '../settings/settings.defaults';
import { RefundRefused } from './gateway/payment-gateway';

export const NO_PAYMENT =
  'No captured gateway payment found to refund against. Needs manual handling.';
export const GIVEN_ANOTHER_WAY =
  'This money has been refunded another way meanwhile.';
export const INTERRUPTED = 'The last try was interrupted.';
export const GATEWAY_FAILED = 'The payment provider could not complete it.';
const MAY_HAVE_GONE =
  'The payment provider gave no clear answer, so it may have gone out: check there before paying it by hand.';

export const minutesAfter = (now: Date, minutes: number): Date =>
  new Date(now.getTime() + minutes * 60_000);

/** What a try that did not go through leaves behind. */
export interface FailedTry {
  /** Null: it is not tried again. */
  nextTryAt: Date | null;
  /** The money may have gone all the same. */
  isUnsure: boolean;
  reason: string;
}

export function failedTry(
  error: unknown,
  /** Tries so far, this one included. */
  tries: number,
  policy: RefundRetryPolicy,
  now: Date,
): FailedTry {
  const refusal = error instanceof RefundRefused ? error : null;
  const isUnsure = !refusal;
  const text = error instanceof Error ? error.message : 'Gateway refund failed';

  if (refusal?.permanent || tries >= policy.maxTries) {
    const reason = isUnsure ? `${MAY_HAVE_GONE} (${text})` : text;
    return { nextTryAt: null, isUnsure, reason };
  }

  const pauses = policy.pausesMinutes;
  const pause = pauses[Math.min(tries, pauses.length) - 1] ?? policy.stuckAfterMinutes;
  return { nextTryAt: minutesAfter(now, pause), isUnsure, reason: text };
}
