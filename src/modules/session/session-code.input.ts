import { Throttle } from '@nestjs/throttler';
import { Matches } from 'class-validator';

/** The code the customer reads out — four digits, nothing else. */
export class SessionCodeDto {
  @Matches(/^\d{4}$/, { message: 'Enter the 4-digit code' })
  otp!: string;
}

/** Tries per session, start and end together, before the wait below. */
export const SESSION_CODE_TRIES = 10;
export const SESSION_CODE_WINDOW_MS = 15 * 60_000;

/**
 * A 4-digit code can be guessed, so the project's throttle is tightened on
 * every route that takes one. Counted per **session**, not per IP: a trainer
 * who changes network gains nothing, and trainers sharing a mobile operator's
 * address do not use up each other's tries. All the routes share one count.
 *
 * Lower-cased because a UUID is accepted in either case.
 */
export const SessionCodeThrottle = () =>
  Throttle({
    default: {
      limit: SESSION_CODE_TRIES,
      ttl: SESSION_CODE_WINDOW_MS,
      getTracker: (req: { params?: { id?: string } }) =>
        String(req.params?.id ?? '').toLowerCase(),
      generateKey: (_context, sessionId, name) =>
        `session-code:${name}:${sessionId}`,
    },
  });
