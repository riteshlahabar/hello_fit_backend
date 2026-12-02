/**
 * `dd-mm-yyyy` on the wire and on every screen (client, 19-11-2026 — hard rule
 * 4 in `claude.md`, detail in `state/date-format.md`).
 *
 * Formatting only. A session date is a calendar day normalised to UTC midnight
 * and that is `common/dates/calendar.ts`'s job — do not mix the two. These
 * helpers read a `Date` and produce the string a person sees; nothing here is
 * ever stored, because a `date` column holds a day, not characters.
 *
 * Rollout is file-by-file: new code uses these, old code converts as it is
 * touched. An endpoint already shipped to all four surfaces is only flipped
 * with the client's go-ahead for that screen.
 */

import { istWallClock } from './timezone';

const pad = (value: number): string => String(value).padStart(2, '0');

/**
 * `19-11-2026`, read in **Asia/Kolkata** (client, 02-12-2026).
 *
 * Not the server's zone — a UTC VPS printed the previous day for anything
 * after 18:30 IST. Not plain UTC either, which is what this did until now:
 * safe for a calendar day but wrong for a real timestamp, and this helper
 * takes both.
 *
 * A calendar day is unaffected: it is stored at UTC midnight and IST is
 * *ahead* of UTC, so the IST reading of that instant is 05:30 on the very
 * same day. The conversion only ever moves an instant, never a day.
 */
export function formatDate(value: Date): string {
  const ist = istWallClock(value);

  return [
    pad(ist.getUTCDate()),
    pad(ist.getUTCMonth() + 1),
    ist.getUTCFullYear(),
  ].join('-');
}

/**
 * `Mon` … `Sun` — the weekday in Asia/Kolkata, so it always agrees with the
 * date `formatDate` prints beside it.
 *
 * English short names, hard-coded rather than `toLocaleDateString`: the panel
 * prints what the API sends, and a locale on the server would quietly rename
 * every day the moment the VPS zone or ICU data changed.
 */
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;

export function formatWeekday(value: Date): string {
  return WEEKDAYS[istWallClock(value).getUTCDay()];
}

/**
 * `19-11-2026 14:30:05` — the same day, with the clock, **in IST**.
 *
 * This is the one that was visibly wrong: it printed the UTC clock, so every
 * timestamp on every admin screen read 5h30 behind the time the admin had
 * actually done the thing.
 */
export function formatDateTime(value: Date): string {
  const ist = istWallClock(value);

  const clock = [
    pad(ist.getUTCHours()),
    pad(ist.getUTCMinutes()),
    pad(ist.getUTCSeconds()),
  ].join(':');

  return `${formatDate(value)} ${clock}`;
}

/** Null in, null out — for the many nullable date columns. */
export function formatDateOrNull(value: Date | null | undefined): string | null {
  return value ? formatDate(value) : null;
}

export function formatDateTimeOrNull(
  value: Date | null | undefined,
): string | null {
  return value ? formatDateTime(value) : null;
}

/** Four letters is a month name, so `19-11-2026` and never `11-19-2026`. */
const DDMMYYYY = /^(\d{2})-(\d{2})-(\d{4})$/;

/**
 * Reads `dd-mm-yyyy` back, for request bodies. Returns null on anything else,
 * including a real date that is written the other way round — the caller
 * decides whether that is a 400 or a fall-through to ISO, because both formats
 * are still accepted on input during the rollout.
 */
export function parseDdMmYyyy(value: string): Date | null {
  const match = DDMMYYYY.exec(value.trim());
  if (!match) return null;

  const [, dd, mm, yyyy] = match;
  const day = Number(dd);
  const month = Number(mm);
  const year = Number(yyyy);

  const parsed = new Date(Date.UTC(year, month - 1, day));

  // Date.UTC rolls 31-02 forward into March rather than failing, so the only
  // way to reject an impossible day is to read the result back.
  const roundTrips =
    parsed.getUTCFullYear() === year &&
    parsed.getUTCMonth() === month - 1 &&
    parsed.getUTCDate() === day;

  return roundTrips ? parsed : null;
}

/**
 * `dd-mm-yyyy` → `yyyy-mm-dd`, for a `@Transform` in front of `@IsISO8601`.
 *
 * Both formats are accepted on input while the rollout runs: the four client
 * surfaces do not ship together, so an endpoint that only took ISO yesterday
 * has to keep taking it. Anything that is not `dd-mm-yyyy` passes straight
 * through untouched and the validator decides on it.
 */
export function ddMmYyyyToIsoDate(value: unknown): unknown {
  if (typeof value !== 'string') return value;

  const parsed = parseDdMmYyyy(value);
  if (!parsed) return value;

  return parsed.toISOString().slice(0, 10);
}
