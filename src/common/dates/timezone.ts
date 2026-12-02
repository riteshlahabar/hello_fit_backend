/**
 * The project timezone, in one place: **Asia/Kolkata** (client, 02-12-2026).
 *
 * HelloFit is an Indian business. Every clock a person reads — a booking
 * time, a "last updated" stamp, a cron that must fire at 07:00 — means
 * 07:00 in Kolkata, never 07:00 wherever the server happens to sit. Until
 * now that was left to the machine's own zone: this laptop runs IST so the
 * numbers looked right, while a UTC VPS printed every time 5h30 early.
 *
 * **A fixed offset, not `Intl`, and deliberately so.** India has observed
 * UTC+05:30 without daylight saving since 1945, so a lookup buys nothing and
 * costs the two things this file exists to remove: a dependency on the host's
 * ICU data, and a different answer on two machines. `@Cron` is the one place
 * that takes the IANA name instead, because `@nestjs/schedule` wants a zone.
 *
 * Nothing here stores anything. A `date` column still holds a day and a
 * `timestamptz` still holds an instant — the zone is applied on the way out,
 * exactly as the `dd-mm-yyyy` rule applies the format on the way out.
 */

/** For `@Cron(..., { timeZone: IST_ZONE })` and nothing else. */
export const IST_ZONE = 'Asia/Kolkata';

/** +05:30, in minutes. Fixed — India has no daylight saving. */
export const IST_OFFSET_MINUTES = 330;

const IST_OFFSET_MS = IST_OFFSET_MINUTES * 60_000;

/**
 * A `Date` whose **UTC fields read as the IST wall clock**.
 *
 * `getUTCHours()` on the result is the hour a person in Pune sees. Read it
 * with the `getUTC*` family only — its `getTime()` is shifted and meaningless
 * as an instant, so it must never be stored, compared or sent anywhere.
 * Display and day-bucketing, nothing else.
 */
export function istWallClock(instant: Date): Date {
  return new Date(instant.getTime() + IST_OFFSET_MS);
}

/**
 * The real instant of an IST wall-clock time — the inverse of the above.
 *
 * `07:00 on 19-11-2026 IST` is `01:30Z`, and that is what a refund window or
 * a lateness check has to measure against. `minuteOfDay` is minutes from
 * local midnight, the way every slot in this system is stored.
 */
export function instantFromIst(
  year: number,
  monthIndex: number,
  day: number,
  minuteOfDay = 0,
): Date {
  return new Date(
    Date.UTC(year, monthIndex, day) + minuteOfDay * 60_000 - IST_OFFSET_MS,
  );
}
