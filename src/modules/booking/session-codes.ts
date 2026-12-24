import { randomInt } from 'node:crypto';

/**
 * A session's two 4-digit codes: the Start OTP (`checkInOtp`) and the End OTP
 * (`checkOutOtp`). The customer reads them out; the trainer types them in.
 */
export interface SessionCodes {
  checkInOtp: string | null;
  checkOutOtp: string | null;
}

/** For a query that must not carry them out of the database at all. */
export const WITHOUT_SESSION_CODES = {
  checkInOtp: true,
  checkOutOtp: true,
} as const;

const CODES = 10_000;

const print = (value: number): string => value.toString().padStart(4, '0');

/** A code that differs from `other`. Null means there is nothing to avoid. */
export function mintCodeOtherThan(other: string | null): string {
  if (other === null) return print(randomInt(0, CODES));

  // One of the 9,999 values that are not `other`, each as likely as the next.
  return print((Number(other) + randomInt(1, CODES)) % CODES);
}

/** Both codes for a new session. Never the same one twice. */
export function mintSessionCodes(): { checkInOtp: string; checkOutOtp: string } {
  const checkInOtp = mintCodeOtherThan(null);
  return { checkInOtp, checkOutOtp: mintCodeOtherThan(checkInOtp) };
}

/** Statuses in which the session can still be started. */
const BEFORE_START = new Set([
  'PENDING_PAYMENT',
  'CONFIRMED',
  'ASSIGNED',
  'EN_ROUTE',
  'REASSIGNMENT_NEEDED',
  'RESCHEDULE_REQUESTED',
  // A correct Start OTP on the day still overturns the automatic flag.
  'NO_SHOW_TEACHER',
]);

/**
 * The session as its own customer may see it: the Start OTP until it starts,
 * the End OTP only while it runs, and neither once it is over. Decided here
 * and not in the apps, so the End OTP never leaves the server early.
 */
export function withCustomerCodes<T extends SessionCodes & { status: string }>(
  session: T,
): T {
  return {
    ...session,
    checkInOtp: BEFORE_START.has(session.status) ? session.checkInOtp : null,
    checkOutOtp: session.status === 'IN_PROGRESS' ? session.checkOutOtp : null,
  };
}
